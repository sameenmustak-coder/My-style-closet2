import { ConflictError, NotFoundError, ValidationError } from '../../../shared/index.ts';
import type { Category } from '../../../shared/repository/entities.ts';
import type { CatalogueRepositories } from '../repository/catalogue.repository.ts';
import {
  type CatalogueAttributes,
  type CategoryTreeNode,
  COLOURS_SETTING_KEY,
  type CreateCategoryDto,
  DEFAULT_COLOURS,
  DEFAULT_SIZES,
  SIZES_SETTING_KEY,
  type UpdateCategoryDto,
} from '../schema/category.schema.ts';

export class CatalogueService {
  private readonly repos: CatalogueRepositories;

  constructor(repos: CatalogueRepositories) {
    this.repos = repos;
  }

  private async ensureParentExists(parentId: number | null): Promise<void> {
    if (parentId === null) {
      return;
    }
    const parent = await this.repos.categories.findById(parentId);
    if (!parent) {
      throw new NotFoundError('Parent category not found');
    }
  }

  private async assertNoCycle(categoryId: number, nextParentId: number | null): Promise<void> {
    if (nextParentId === null) {
      return;
    }
    if (nextParentId === categoryId) {
      throw new ValidationError('Circular parent relationship detected', [
        { field: 'parent_id', message: 'A category cannot be its own parent' },
      ]);
    }

    const all = await this.repos.categories.findAll();
    const byId = new Map(all.map((c) => [c.id, c]));
    const visited = new Set<number>([categoryId]);

    let cursor: number | null = nextParentId;
    while (cursor !== null) {
      if (visited.has(cursor)) {
        throw new ValidationError('Circular parent relationship detected', [
          {
            field: 'parent_id',
            message: 'A category cannot be moved under one of its descendants',
          },
        ]);
      }
      visited.add(cursor);
      cursor = byId.get(cursor)?.parent_id ?? null;
    }
  }

  private async readStringListSetting(key: string, fallback: string[]): Promise<string[]> {
    const setting = await this.repos.settings.findByKey(key);
    if (!setting) {
      return [...fallback];
    }
    try {
      const parsed: unknown = JSON.parse(setting.value);
      return Array.isArray(parsed) && parsed.every((item) => typeof item === 'string')
        ? parsed
        : [...fallback];
    } catch {
      return [...fallback];
    }
  }

  private async writeStringListSetting(
    key: string,
    values: string[],
    adminUserId: number,
    action: string,
  ): Promise<string[]> {
    const serialized = JSON.stringify(values);
    const existing = await this.repos.settings.findByKey(key);
    const saved = existing
      ? await this.repos.settings.update(existing.id, { value: serialized })
      : await this.repos.settings.create({ key, value: serialized });

    await this.repos.audit_logs.create({
      user_id: adminUserId,
      action,
      entity: 'settings',
      entity_id: saved?.id ?? 0,
    });

    return [...values];
  }

  async createCategory(adminUserId: number, input: CreateCategoryDto): Promise<Category> {
    await this.ensureParentExists(input.parent_id);

    const created = await this.repos.categories.create({
      name: input.name,
      slug: input.slug,
      parent_id: input.parent_id,
    });

    await this.repos.audit_logs.create({
      user_id: adminUserId,
      action: 'category_created',
      entity: 'categories',
      entity_id: created.id,
    });

    return created;
  }

  async updateCategory(
    adminUserId: number,
    categoryId: number,
    input: UpdateCategoryDto,
  ): Promise<Category> {
    const existing = await this.repos.categories.findById(categoryId);
    if (!existing) {
      throw new NotFoundError('Category not found');
    }

    if (input.parent_id !== undefined) {
      await this.ensureParentExists(input.parent_id);
      await this.assertNoCycle(categoryId, input.parent_id);
    }

    const updated = await this.repos.categories.update(categoryId, input);
    if (!updated) {
      throw new NotFoundError('Category not found');
    }

    await this.repos.audit_logs.create({
      user_id: adminUserId,
      action: 'category_updated',
      entity: 'categories',
      entity_id: categoryId,
    });

    return updated;
  }

  async deleteCategory(adminUserId: number, categoryId: number): Promise<{ deleted: true }> {
    const existing = await this.repos.categories.findById(categoryId);
    if (!existing) {
      throw new NotFoundError('Category not found');
    }

    const children = await this.repos.categories.findWhere((c) => c.parent_id === categoryId);
    if (children.length > 0) {
      throw new ConflictError('Cannot delete a category that has child categories');
    }

    const linkedProducts = await this.repos.products.findWhere((p) => p.category_id === categoryId);
    if (linkedProducts.length > 0) {
      throw new ConflictError('Cannot delete a category that still has products');
    }

    await this.repos.categories.delete(categoryId);
    await this.repos.audit_logs.create({
      user_id: adminUserId,
      action: 'category_deleted',
      entity: 'categories',
      entity_id: categoryId,
    });

    return { deleted: true };
  }

  async listFlatCategories(): Promise<Category[]> {
    const all = await this.repos.categories.findAll();
    return all.sort((a, b) => a.id - b.id);
  }

  async getCategoryTree(): Promise<CategoryTreeNode[]> {
    const all = await this.listFlatCategories();
    const nodes = new Map<number, CategoryTreeNode>();
    for (const cat of all) {
      nodes.set(cat.id, { ...cat, children: [] });
    }

    const roots: CategoryTreeNode[] = [];
    for (const cat of all) {
      const node = nodes.get(cat.id)!;
      if (cat.parent_id !== null && nodes.has(cat.parent_id)) {
        nodes.get(cat.parent_id)!.children.push(node);
      } else {
        roots.push(node);
      }
    }
    return roots;
  }

  async getCategoryById(categoryId: number): Promise<CategoryTreeNode> {
    const cat = await this.repos.categories.findById(categoryId);
    if (!cat) {
      throw new NotFoundError('Category not found');
    }
    const children = await this.repos.categories.findWhere((c) => c.parent_id === categoryId);
    return {
      ...cat,
      children: children.map((c) => ({ ...c, children: [] })),
    };
  }

  async getAttributes(): Promise<CatalogueAttributes> {
    const [sizes, colours] = await Promise.all([
      this.readStringListSetting(SIZES_SETTING_KEY, DEFAULT_SIZES),
      this.readStringListSetting(COLOURS_SETTING_KEY, DEFAULT_COLOURS),
    ]);
    return { sizes, colours };
  }

  async updateSizes(adminUserId: number, sizes: string[]): Promise<CatalogueAttributes> {
    await this.writeStringListSetting(
      SIZES_SETTING_KEY,
      sizes,
      adminUserId,
      'attributes_sizes_updated',
    );
    return this.getAttributes();
  }

  async updateColours(adminUserId: number, colours: string[]): Promise<CatalogueAttributes> {
    await this.writeStringListSetting(
      COLOURS_SETTING_KEY,
      colours,
      adminUserId,
      'attributes_colours_updated',
    );
    return this.getAttributes();
  }
}
