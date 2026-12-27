import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../../app.ts';
import { createInMemoryRepositories, ValidationError } from '../../../shared/index.ts';
import { pickAuthRepositories } from '../../auth/repository/auth.repository.ts';
import { AuthService } from '../../auth/service/auth.service.ts';
import { hashPassword } from '../../auth/service/crypto.ts';
import { FakeOtpProvider } from '../../auth/service/otp.provider.ts';
import { pickCatalogueRepositories } from '../repository/catalogue.repository.ts';
import {
  DEFAULT_COLOURS,
  DEFAULT_SIZES,
  SIZES_SETTING_KEY,
  validateAttributeValues,
  validateCreateCategory,
  validateUpdateCategory,
} from '../schema/category.schema.ts';
import { CatalogueService } from '../service/catalogue.service.ts';

async function setupCatalogueTestApp() {
  const repos = createInMemoryRepositories();
  const catalogueService = new CatalogueService(pickCatalogueRepositories(repos));
  const authService = new AuthService({
    repos: pickAuthRepositories(repos),
    otpProvider: new FakeOtpProvider(),
    config: {
      tokenSecret: 'test-secret-for-catalogue-module-tests',
      accessTokenTtlSeconds: 900,
      refreshTokenTtlSeconds: 604_800,
      otpTtlSeconds: 300,
      otpMaxAttempts: 3,
      loginMaxAttempts: 5,
      loginLockoutMs: 900_000,
    },
  });
  const app = createApp({ repositories: repos, authService, catalogueService });

  await repos.users.create({
    role: 'admin',
    name: 'Platform Admin',
    phone: '9000000001',
    email: 'admin-cat@example.com',
    password_hash: hashPassword('AdminPass123!'),
    status: 'active',
  });
  const adminLogin = await request(app).post('/api/v1/auth/login').send({
    email: 'admin-cat@example.com',
    password: 'AdminPass123!',
  });

  const customerRes = await request(app).post('/api/v1/auth/register').send({
    name: 'Kavya Shopper',
    email: 'kavya-cat@example.com',
    password: 'Password123!',
    role: 'customer',
  });

  const sellerRes = await request(app).post('/api/v1/auth/register').send({
    name: 'Meena Boutique',
    email: 'meena-cat@example.com',
    password: 'Password123!',
    role: 'seller',
  });

  return {
    app,
    repos,
    catalogueService,
    adminToken: adminLogin.body.data.accessToken as string,
    customerToken: customerRes.body.data.accessToken as string,
    sellerToken: sellerRes.body.data.accessToken as string,
  };
}

describe('Categories and attributes (Stage 9 — ADM-02, DB 6)', () => {
  it('UNIT-CAT-01: validates category create/update payloads and attribute value lists', () => {
    const expectValidationDetail = (fn: () => unknown, pattern: RegExp) => {
      let caught: unknown;
      try {
        fn();
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(ValidationError);
      const err = caught as ValidationError;
      const combined = [err.message, ...(err.details?.map((d) => d.message) ?? [])].join(' | ');
      expect(combined).toMatch(pattern);
    };

    expect(validateCreateCategory({ name: ' Ethnic Wear ', slug: 'ETHNIC-WEAR' })).toEqual({
      name: 'Ethnic Wear',
      slug: 'ethnic-wear',
      parent_id: null,
    });
    expect(validateUpdateCategory({ parent_id: null })).toEqual({ parent_id: null });

    expectValidationDetail(() => validateCreateCategory(null), /JSON object/i);
    expectValidationDetail(() => validateCreateCategory([]), /JSON object/i);
    expectValidationDetail(
      () => validateCreateCategory({ name: 'Tops', slug: 'tops', extra: true }),
      /Unexpected field/i,
    );
    expectValidationDetail(() => validateCreateCategory({ name: 123, slug: 'tops' }), /string/i);
    expectValidationDetail(
      () => validateCreateCategory({ name: 'A', slug: 'tops' }),
      /between 2 and 80/i,
    );
    expectValidationDetail(() => validateCreateCategory({ name: 'Tops', slug: 123 }), /string/i);
    expectValidationDetail(
      () => validateCreateCategory({ name: 'Tops', slug: 'Bad Slug!' }),
      /slug/i,
    );
    expectValidationDetail(
      () => validateCreateCategory({ name: 'Tops', slug: 'tops', parent_id: 0 }),
      /parent_id/i,
    );
    expectValidationDetail(() => validateUpdateCategory({}), /at least one field/i);

    expectValidationDetail(
      () => validateAttributeValues({ values: [] }, 'sizes', 1, 20),
      /non-empty/i,
    );
    expectValidationDetail(
      () => validateAttributeValues({ values: 'S' }, 'sizes', 1, 20),
      /non-empty/i,
    );
    expectValidationDetail(
      () => validateAttributeValues({ values: [123] }, 'sizes', 1, 20),
      /string/i,
    );
    expectValidationDetail(
      () => validateAttributeValues({ values: ['A'] }, 'colours', 2, 40),
      /between 2 and 40/i,
    );
    expectValidationDetail(
      () => validateAttributeValues({ values: ['Red', 'red'] }, 'colours', 2, 40),
      /Duplicate/i,
    );
    expectValidationDetail(
      () => validateAttributeValues({ values: ['S'], extra: true }, 'sizes', 1, 20),
      /Unexpected field/i,
    );
  });

  it('API-CAT-01: admin creates nested category tree, lists tree/flat/detail, updates, moves to root, and logs audits', async () => {
    const { app, repos, adminToken } = await setupCatalogueTestApp();

    const ethnic = await request(app)
      .post('/api/v1/admin/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Ethnic Wear', slug: 'ethnic-wear' });
    expect(ethnic.status).toBe(201);
    const ethnicId = ethnic.body.data.id as number;

    const sarees = await request(app)
      .post('/api/v1/admin/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Sarees', slug: 'sarees', parent_id: ethnicId });
    expect(sarees.status).toBe(201);
    const sareesId = sarees.body.data.id as number;

    const silk = await request(app)
      .post('/api/v1/admin/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Silk Sarees', slug: 'silk-sarees', parent_id: sareesId });
    expect(silk.status).toBe(201);
    const silkId = silk.body.data.id as number;

    // Duplicate slug -> 409
    const dupSlug = await request(app)
      .post('/api/v1/admin/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Sarees Dup', slug: 'sarees' });
    expect(dupSlug.status).toBe(409);

    // Missing parent -> 404
    const missingParent = await request(app)
      .post('/api/v1/admin/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Orphan', slug: 'orphan', parent_id: 9999 });
    expect(missingParent.status).toBe(404);

    // Public tree has 3 levels
    const tree = await request(app).get('/api/v1/categories');
    expect(tree.status).toBe(200);
    expect(tree.body.data).toHaveLength(1);
    expect(tree.body.data[0].slug).toBe('ethnic-wear');
    expect(tree.body.data[0].children[0].slug).toBe('sarees');
    expect(tree.body.data[0].children[0].children[0].slug).toBe('silk-sarees');

    // Public flat list
    const flat = await request(app).get('/api/v1/categories/flat');
    expect(flat.status).toBe(200);
    expect(flat.body.data).toHaveLength(3);

    // Public detail with direct children
    const detail = await request(app).get(`/api/v1/categories/${ethnicId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.children).toHaveLength(1);
    expect(detail.body.data.children[0].id).toBe(sareesId);

    // Rename & move silk back to root (parent_id: null)
    const moved = await request(app)
      .patch(`/api/v1/admin/categories/${silkId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Pure Silk Sarees', slug: 'pure-silk-sarees', parent_id: null });
    expect(moved.status).toBe(200);
    expect(moved.body.data.parent_id).toBeNull();
    expect(moved.body.data.name).toBe('Pure Silk Sarees');

    const treeAfterMove = await request(app).get('/api/v1/categories');
    expect(treeAfterMove.body.data).toHaveLength(2);

    // Updating slug to another category's slug -> 409
    const slugConflict = await request(app)
      .patch(`/api/v1/admin/categories/${silkId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ slug: 'sarees' });
    expect(slugConflict.status).toBe(409);

    // Audit trail recorded
    const createdAudits = await repos.audit_logs.findWhere((a) => a.action === 'category_created');
    const updatedAudits = await repos.audit_logs.findWhere((a) => a.action === 'category_updated');
    expect(createdAudits).toHaveLength(3);
    expect(updatedAudits).toHaveLength(1);
  });

  it('API-CAT-02: rejects self-parent, 2-node, and 3-node circular parent relationships', async () => {
    const { app, adminToken } = await setupCatalogueTestApp();

    const aRes = await request(app)
      .post('/api/v1/admin/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Node A', slug: 'node-a' });
    const aId = aRes.body.data.id as number;

    const bRes = await request(app)
      .post('/api/v1/admin/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Node B', slug: 'node-b', parent_id: aId });
    const bId = bRes.body.data.id as number;

    const cRes = await request(app)
      .post('/api/v1/admin/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Node C', slug: 'node-c', parent_id: bId });
    const cId = cRes.body.data.id as number;

    // Self-parent: A -> A
    const selfCycle = await request(app)
      .patch(`/api/v1/admin/categories/${aId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ parent_id: aId });
    expect(selfCycle.status).toBe(400);
    expect(selfCycle.body.error.message).toMatch(/Circular/i);

    // 2-node cycle: A -> B (where B -> A)
    const twoCycle = await request(app)
      .patch(`/api/v1/admin/categories/${aId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ parent_id: bId });
    expect(twoCycle.status).toBe(400);
    expect(twoCycle.body.error.message).toMatch(/Circular/i);

    // 3-node cycle: A -> C (where C -> B -> A)
    const threeCycle = await request(app)
      .patch(`/api/v1/admin/categories/${aId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ parent_id: cId });
    expect(threeCycle.status).toBe(400);
    expect(threeCycle.body.error.message).toMatch(/Circular/i);

    // Tree remains acyclic after rejected moves
    const tree = await request(app).get('/api/v1/categories');
    expect(tree.body.data).toHaveLength(1);
    expect(tree.body.data[0].id).toBe(aId);
  });

  it('API-CAT-03: blocks deleting categories with children or products, allows deleting empty leaf', async () => {
    const { app, repos, adminToken } = await setupCatalogueTestApp();

    const parent = await request(app)
      .post('/api/v1/admin/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Dresses', slug: 'dresses' });
    const parentId = parent.body.data.id as number;

    const child = await request(app)
      .post('/api/v1/admin/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Maxi Dresses', slug: 'maxi-dresses', parent_id: parentId });
    const childId = child.body.data.id as number;

    // Seed a product attached to the child category
    const product = await repos.products.create({
      shop_id: 1,
      category_id: childId,
      title: 'Floral Maxi Dress',
      description: 'Breathable cotton maxi dress',
      price_paise: 199900,
      mrp_paise: 249900,
      gst_percent: 12,
      stitching_available: false,
      status: 'active',
    });

    // Cannot delete category with children
    const delWithChild = await request(app)
      .delete(`/api/v1/admin/categories/${parentId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delWithChild.status).toBe(409);
    expect(delWithChild.body.error.message).toMatch(/child categories/i);

    // Cannot delete category with linked products
    const delWithProduct = await request(app)
      .delete(`/api/v1/admin/categories/${childId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delWithProduct.status).toBe(409);
    expect(delWithProduct.body.error.message).toMatch(/still has products/i);

    // Detach product by moving it to parent, then child leaf can be deleted
    await repos.products.update(product.id, { category_id: parentId });
    const delLeaf = await request(app)
      .delete(`/api/v1/admin/categories/${childId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delLeaf.status).toBe(200);
    expect(delLeaf.body.data).toEqual({ deleted: true });

    const deletedAudit = await repos.audit_logs.findWhere((a) => a.action === 'category_deleted');
    expect(deletedAudit).toHaveLength(1);
    expect(deletedAudit[0].entity_id).toBe(childId);

    // Deleting non-existent category -> 404
    const delMissing = await request(app)
      .delete(`/api/v1/admin/categories/${childId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delMissing.status).toBe(404);
  });

  it('API-CAT-04: serves default sizes and colours, allows admin replacement, and falls back on bad JSON', async () => {
    const { app, repos, adminToken } = await setupCatalogueTestApp();

    const defaults = await request(app).get('/api/v1/catalogue/attributes');
    expect(defaults.status).toBe(200);
    expect(defaults.body.data).toEqual({
      sizes: DEFAULT_SIZES,
      colours: DEFAULT_COLOURS,
    });

    // Replace sizes (creates setting) then replace again (updates setting)
    const sizes1 = await request(app)
      .put('/api/v1/admin/catalogue/attributes/sizes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ values: ['S', 'M', 'L', 'Free Size'] });
    expect(sizes1.status).toBe(200);
    expect(sizes1.body.data.sizes).toEqual(['S', 'M', 'L', 'Free Size']);

    const sizes2 = await request(app)
      .put('/api/v1/admin/catalogue/attributes/sizes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ values: ['XS', 'S', 'M', 'L', 'XL'] });
    expect(sizes2.status).toBe(200);
    expect(sizes2.body.data.sizes).toEqual(['XS', 'S', 'M', 'L', 'XL']);

    const colours = await request(app)
      .put('/api/v1/admin/catalogue/attributes/colours')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ values: ['Burgundy', 'Ivory', 'Sage'] });
    expect(colours.status).toBe(200);
    expect(colours.body.data.colours).toEqual(['Burgundy', 'Ivory', 'Sage']);

    // Invalid payloads rejected
    expect(
      (
        await request(app)
          .put('/api/v1/admin/catalogue/attributes/sizes')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ values: [] })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .put('/api/v1/admin/catalogue/attributes/colours')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ values: ['Navy', 'navy'] })
      ).status,
    ).toBe(400);

    // Malformed setting JSON falls back safely to defaults
    const sizeSetting = await repos.settings.findByKey(SIZES_SETTING_KEY);
    await repos.settings.update(sizeSetting!.id, { value: '{broken-json' });
    const afterCorrupt = await request(app).get('/api/v1/catalogue/attributes');
    expect(afterCorrupt.status).toBe(200);
    expect(afterCorrupt.body.data.sizes).toEqual(DEFAULT_SIZES);

    // Non-string array JSON falls back safely to defaults
    await repos.settings.update(sizeSetting!.id, { value: JSON.stringify([1, 2, 3]) });
    const afterNonString = await request(app).get('/api/v1/catalogue/attributes');
    expect(afterNonString.body.data.sizes).toEqual(DEFAULT_SIZES);

    const audits = await repos.audit_logs.findWhere(
      (a) => a.action === 'attributes_sizes_updated' || a.action === 'attributes_colours_updated',
    );
    expect(audits).toHaveLength(3);
  });

  it('API-CAT-05: enforces admin RBAC and handles invalid/missing category IDs', async () => {
    const { app, adminToken, customerToken, sellerToken } = await setupCatalogueTestApp();

    // Unauthenticated -> 401
    expect(
      (await request(app).post('/api/v1/admin/categories').send({ name: 'Tops', slug: 'tops' }))
        .status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .put('/api/v1/admin/catalogue/attributes/sizes')
          .send({ values: ['S', 'M'] })
      ).status,
    ).toBe(401);

    // Customer & seller -> 403
    for (const token of [customerToken, sellerToken]) {
      expect(
        (
          await request(app)
            .post('/api/v1/admin/categories')
            .set('Authorization', `Bearer ${token}`)
            .send({ name: 'Tops', slug: 'tops' })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .put('/api/v1/admin/catalogue/attributes/colours')
            .set('Authorization', `Bearer ${token}`)
            .send({ values: ['Red'] })
        ).status,
      ).toBe(403);
    }

    // Invalid IDs & missing records
    expect((await request(app).get('/api/v1/categories/abc')).status).toBe(400);
    expect((await request(app).get('/api/v1/categories/0')).status).toBe(400);
    expect((await request(app).get('/api/v1/categories/9999')).status).toBe(404);
    expect(
      (
        await request(app)
          .patch('/api/v1/admin/categories/9999')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ name: 'Ghost' })
      ).status,
    ).toBe(404);
  });
});
