import {
  ConflictError,
  type ImageStorage,
  NotFoundError,
  ValidationError,
} from '../../../shared/index.ts';
import type { ProductImage } from '../../../shared/repository/entities.ts';
import type { CatalogueRepositories } from '../repository/catalogue.repository.ts';
import {
  type AttachImageUrlDto,
  MAX_IMAGES_PER_PRODUCT,
  validateImageUploadBuffer,
} from '../schema/image.schema.ts';

export class ImageService {
  private readonly repos: CatalogueRepositories;
  private readonly storage: ImageStorage;

  constructor(options: { repos: CatalogueRepositories; storage: ImageStorage }) {
    this.repos = options.repos;
    this.storage = options.storage;
  }

  private async assertOwnsProduct(userId: number, productId: number): Promise<void> {
    const product = await this.repos.products.findById(productId);
    if (!product) {
      throw new NotFoundError('Product not found');
    }
    const sellers = await this.repos.sellers.findWhere((s) => s.user_id === userId);
    const seller = sellers[0];
    if (!seller) {
      throw new NotFoundError('Product not found');
    }
    const shop = await this.repos.shops.findById(product.shop_id);
    if (!shop || shop.seller_id !== seller.id) {
      throw new NotFoundError('Product not found');
    }
  }

  private async getSortedProductImages(productId: number): Promise<ProductImage[]> {
    const images = await this.repos.product_images.findWhere((img) => img.product_id === productId);
    return images.sort((a, b) => a.position - b.position || a.id - b.id);
  }

  private async normalizePositions(productId: number): Promise<ProductImage[]> {
    const images = await this.getSortedProductImages(productId);
    const normalized: ProductImage[] = [];
    for (let i = 0; i < images.length; i += 1) {
      const targetPos = i + 1;
      if (images[i].position !== targetPos) {
        const updated = await this.repos.product_images.update(images[i].id, {
          position: targetPos,
        });
        if (updated) {
          normalized.push(updated);
          continue;
        }
      }
      normalized.push(images[i]);
    }
    return normalized;
  }

  async uploadProductImage(
    userId: number,
    productId: number,
    buffer: Buffer,
    declaredContentType: string | undefined,
  ): Promise<ProductImage> {
    await this.assertOwnsProduct(userId, productId);

    const existing = await this.getSortedProductImages(productId);
    if (existing.length >= MAX_IMAGES_PER_PRODUCT) {
      throw new ConflictError(`A product can have at most ${MAX_IMAGES_PER_PRODUCT} images`);
    }

    const contentType = validateImageUploadBuffer(
      buffer,
      declaredContentType,
      this.storage.maxBytes,
    );
    const stored = await this.storage.save({
      data: buffer,
      contentType,
      folder: 'products',
    });

    try {
      return await this.repos.product_images.create({
        product_id: productId,
        url: stored.url,
        position: existing.length + 1,
      });
    } catch (err) {
      await this.storage.delete(stored.url);
      throw err;
    }
  }

  async attachProductImageUrl(
    userId: number,
    productId: number,
    input: AttachImageUrlDto,
  ): Promise<ProductImage> {
    await this.assertOwnsProduct(userId, productId);

    if (!this.storage.isOwnedUrl(input.url)) {
      throw new ValidationError('Image URL must belong to platform storage', [
        {
          field: 'url',
          message: `URL must reside under platform storage prefix "${this.storage.publicBaseUrl}"`,
        },
      ]);
    }

    const existing = await this.getSortedProductImages(productId);
    if (existing.length >= MAX_IMAGES_PER_PRODUCT) {
      throw new ConflictError(`A product can have at most ${MAX_IMAGES_PER_PRODUCT} images`);
    }

    const position = input.position ?? existing.length + 1;
    const created = await this.repos.product_images.create({
      product_id: productId,
      url: input.url,
      position,
    });

    if (input.position !== undefined && input.position <= existing.length) {
      const reordered = [...existing];
      reordered.splice(input.position - 1, 0, created);
      for (let i = 0; i < reordered.length; i += 1) {
        await this.repos.product_images.update(reordered[i].id, { position: i + 1 });
      }
      return (await this.repos.product_images.findById(created.id)) ?? created;
    }

    return created;
  }

  async reorderProductImages(
    userId: number,
    productId: number,
    imageIds: number[],
  ): Promise<ProductImage[]> {
    await this.assertOwnsProduct(userId, productId);

    const existing = await this.getSortedProductImages(productId);
    if (imageIds.length !== existing.length) {
      throw new ValidationError('image_ids must include every image belonging to the product');
    }

    const existingIds = new Set(existing.map((img) => img.id));
    for (const id of imageIds) {
      if (!existingIds.has(id)) {
        throw new ValidationError(`Image ID ${id} does not belong to this product`);
      }
    }

    const results: ProductImage[] = [];
    for (let i = 0; i < imageIds.length; i += 1) {
      const updated = await this.repos.product_images.update(imageIds[i], { position: i + 1 });
      if (updated) {
        results.push(updated);
      }
    }
    return results;
  }

  async replaceProductImage(
    userId: number,
    productId: number,
    imageId: number,
    buffer: Buffer,
    declaredContentType: string | undefined,
  ): Promise<ProductImage> {
    await this.assertOwnsProduct(userId, productId);

    const existing = await this.repos.product_images.findById(imageId);
    if (!existing || existing.product_id !== productId) {
      throw new NotFoundError('Image not found');
    }

    const contentType = validateImageUploadBuffer(
      buffer,
      declaredContentType,
      this.storage.maxBytes,
    );
    const stored = await this.storage.save({
      data: buffer,
      contentType,
      folder: 'products',
    });

    let updated: ProductImage | null;
    try {
      updated = await this.repos.product_images.update(imageId, {
        url: stored.url,
      });
    } catch (err) {
      await this.storage.delete(stored.url);
      throw err;
    }

    if (!updated) {
      await this.storage.delete(stored.url);
      throw new NotFoundError('Image not found');
    }

    await this.storage.delete(existing.url);
    return updated;
  }

  async deleteProductImage(
    userId: number,
    productId: number,
    imageId: number,
  ): Promise<ProductImage[]> {
    await this.assertOwnsProduct(userId, productId);

    const image = await this.repos.product_images.findById(imageId);
    if (!image || image.product_id !== productId) {
      throw new NotFoundError('Image not found');
    }

    await this.repos.product_images.delete(imageId);
    await this.storage.delete(image.url);
    return this.normalizePositions(productId);
  }
}
