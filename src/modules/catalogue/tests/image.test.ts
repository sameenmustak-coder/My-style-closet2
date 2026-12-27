import { mkdtemp, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../app.ts';
import {
  createImageStorage,
  createInMemoryRepositories,
  detectImageMime,
  isUrlOwnedByBase,
  LocalDiskImageStorage,
  PayloadTooLargeError,
  ValidationError,
} from '../../../shared/index.ts';
import { pickAuthRepositories } from '../../auth/repository/auth.repository.ts';
import { AuthService } from '../../auth/service/auth.service.ts';
import { hashPassword } from '../../auth/service/crypto.ts';
import { FakeOtpProvider } from '../../auth/service/otp.provider.ts';
import { pickSellerRepositories } from '../../sellers/repository/seller.repository.ts';
import { RepositoryNotificationHook } from '../../sellers/service/notification.hook.ts';
import { SellerService } from '../../sellers/service/seller.service.ts';
import {
  loadImageStorageConfig,
  MAX_IMAGES_PER_PRODUCT,
  validateAttachImageUrl,
  validateImageUploadBuffer,
  validateReorderImages,
} from '../schema/image.schema.ts';

// Minimal valid magic-byte payloads for JPEG, PNG, and WebP
const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]);
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00]);
const WEBP_BYTES = Buffer.concat([
  Buffer.from('RIFF', 'ascii'),
  Buffer.from([0x10, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP', 'ascii'),
  Buffer.from('VP8 ', 'ascii'),
]);

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

async function setupImageTestApp(maxBytes = 2048) {
  const storageDir = await mkdtemp(path.join(os.tmpdir(), 'msc-img-test-'));
  tempDirs.push(storageDir);

  const imageStorage = new LocalDiskImageStorage({
    rootDir: storageDir,
    publicBaseUrl: '/api/v1/media',
    maxBytes,
  });

  const repos = createInMemoryRepositories();
  const sellerService = new SellerService({
    repos: pickSellerRepositories(repos),
    notificationHook: new RepositoryNotificationHook(repos.notifications),
  });
  const authService = new AuthService({
    repos: pickAuthRepositories(repos),
    otpProvider: new FakeOtpProvider(),
    config: {
      tokenSecret: 'test-secret-for-image-module-tests',
      accessTokenTtlSeconds: 900,
      refreshTokenTtlSeconds: 604_800,
      otpTtlSeconds: 300,
      otpMaxAttempts: 3,
      loginMaxAttempts: 5,
      loginLockoutMs: 900_000,
    },
  });
  const app = createApp({ repositories: repos, authService, sellerService, imageStorage });

  await repos.users.create({
    role: 'admin',
    name: 'Platform Admin',
    phone: '9000000020',
    email: 'admin-img@example.com',
    password_hash: hashPassword('AdminPass123!'),
    status: 'active',
  });
  const adminLogin = await request(app).post('/api/v1/auth/login').send({
    email: 'admin-img@example.com',
    password: 'AdminPass123!',
  });
  const adminToken = adminLogin.body.data.accessToken as string;

  const catRes = await request(app)
    .post('/api/v1/admin/categories')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'Lehengas', slug: 'lehengas' });
  const categoryId = catRes.body.data.id as number;

  const customerRes = await request(app).post('/api/v1/auth/register').send({
    name: 'Ananya Buyer',
    email: 'ananya-img@example.com',
    password: 'Password123!',
    role: 'customer',
  });

  const createApprovedSellerWithProduct = async (phone: string, name: string) => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      name,
      email: `seller-img-${phone}@example.com`,
      password: 'Password123!',
      role: 'seller',
    });
    const token = reg.body.data.accessToken as string;
    const onboard = await request(app)
      .post('/api/v1/sellers/onboarding')
      .set('Authorization', `Bearer ${token}`)
      .send({
        legal_name: `${name} Studio`,
        shop_name: `${name} Boutique`,
        city: 'Gokak',
        address: 'Market Street, Gokak',
      });
    const sellerId = onboard.body.data.seller.id as number;
    const shopId = onboard.body.data.shops[0].id as number;
    await request(app)
      .post(`/api/v1/admin/sellers/${sellerId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    const prod = await request(app)
      .post('/api/v1/seller/products')
      .set('Authorization', `Bearer ${token}`)
      .send({
        shop_id: shopId,
        category_id: categoryId,
        title: `${name} Silk Lehenga`,
        description: 'Handcrafted silk lehenga set',
        price_paise: 399_900,
        mrp_paise: 499_900,
      });
    return { token, productId: prod.body.data.id as number };
  };

  return {
    app,
    storageDir,
    imageStorage,
    customerToken: customerRes.body.data.accessToken as string,
    createApprovedSellerWithProduct,
  };
}

describe('Image handling and storage (Stage 11 — TECH 1, 3; DB 6)', () => {
  it('UNIT-IMG-01: validates magic bytes, storage config, owned URLs (local and R2), and upload schemas', () => {
    expect(detectImageMime(JPEG_BYTES)).toBe('image/jpeg');
    expect(detectImageMime(PNG_BYTES)).toBe('image/png');
    expect(detectImageMime(WEBP_BYTES)).toBe('image/webp');
    expect(detectImageMime(Buffer.from('not-an-image'))).toBeNull();

    const uuid = '11111111-2222-4333-8444-555555555555';
    expect(isUrlOwnedByBase(`/api/v1/media/${uuid}.jpg`, '/api/v1/media')).toBe(true);
    expect(isUrlOwnedByBase(`https://evil.com/api/v1/media/${uuid}.jpg`, '/api/v1/media')).toBe(
      false,
    );
    expect(isUrlOwnedByBase(`/api/v1/media/${uuid}.jpg?foo=1`, '/api/v1/media')).toBe(false);
    expect(isUrlOwnedByBase(`/api/v1/media/../${uuid}.jpg`, '/api/v1/media')).toBe(false);
    expect(isUrlOwnedByBase('/api/v1/media/not-a-uuid.jpg', '/api/v1/media')).toBe(false);

    // Absolute CDN base (future Cloudflare R2)
    const r2Base = 'https://cdn.mystylecloset.in/assets';
    expect(isUrlOwnedByBase(`${r2Base}/${uuid}.webp`, r2Base)).toBe(true);
    expect(isUrlOwnedByBase(`https://evil.com/assets/${uuid}.webp`, r2Base)).toBe(false);
    expect(isUrlOwnedByBase(`http://cdn.mystylecloset.in/assets/${uuid}.webp`, r2Base)).toBe(false);
    expect(isUrlOwnedByBase('javascript:alert(1)', r2Base)).toBe(false);

    // Config loader & R2 guard
    const cfg = loadImageStorageConfig({}, '/api/v1');
    expect(cfg.driver).toBe('local');
    expect(cfg.publicBaseUrl).toBe('/api/v1/media');
    expect(() => loadImageStorageConfig({ IMAGE_STORAGE_DRIVER: 's3' })).toThrow(
      /IMAGE_STORAGE_DRIVER/,
    );
    expect(() => loadImageStorageConfig({ IMAGE_MAX_BYTES: '0' })).toThrow(/IMAGE_MAX_BYTES/);
    expect(() =>
      createImageStorage({
        driver: 'r2',
        localDir: './uploads',
        publicBaseUrl: r2Base,
        maxBytes: 1024,
      }),
    ).toThrow(/Cloudflare R2/);

    // Upload buffer checks
    expect(() => validateImageUploadBuffer(Buffer.alloc(0), 'image/jpeg', 100)).toThrow(
      ValidationError,
    );
    expect(() => validateImageUploadBuffer(JPEG_BYTES, 'image/jpeg', 5)).toThrow(
      PayloadTooLargeError,
    );
    expect(() => validateImageUploadBuffer(JPEG_BYTES, 'image/gif', 100)).toThrow(ValidationError);
    expect(() => validateImageUploadBuffer(Buffer.from('hello world'), 'image/jpeg', 100)).toThrow(
      ValidationError,
    );
    expect(() => validateImageUploadBuffer(PNG_BYTES, 'image/jpeg', 100)).toThrow(ValidationError);

    // Attach/reorder schema checks
    expect(() => validateAttachImageUrl(null)).toThrow(ValidationError);
    expect(() => validateAttachImageUrl({ url: '' })).toThrow(ValidationError);
    expect(() => validateAttachImageUrl({ url: `/api/v1/media/${uuid}.jpg`, position: 9 })).toThrow(
      ValidationError,
    );
    expect(() => validateAttachImageUrl({ url: `/api/v1/media/${uuid}.jpg`, extra: 1 })).toThrow(
      ValidationError,
    );
    expect(() => validateReorderImages({ image_ids: [] })).toThrow(ValidationError);
    expect(() => validateReorderImages({ image_ids: [1, 1] })).toThrow(ValidationError);
    expect(() => validateReorderImages({ image_ids: [0] })).toThrow(ValidationError);
  });

  it('API-IMG-01: uploads valid JPEG, PNG, and WebP images, shows them on product, and serves them safely', async () => {
    const { app, createApprovedSellerWithProduct } = await setupImageTestApp();
    const seller = await createApprovedSellerWithProduct('9876542001', 'Meera');

    const img1 = await request(app)
      .post(`/api/v1/seller/products/${seller.productId}/images`)
      .set('Authorization', `Bearer ${seller.token}`)
      .set('Content-Type', 'image/jpeg')
      .send(JPEG_BYTES);
    expect(img1.status).toBe(201);
    expect(img1.body.data.position).toBe(1);
    expect(img1.body.data.url).toMatch(/^\/api\/v1\/media\/[0-9a-f-]+\.jpg$/);

    const img2 = await request(app)
      .post(`/api/v1/seller/products/${seller.productId}/images`)
      .set('Authorization', `Bearer ${seller.token}`)
      .set('Content-Type', 'image/png')
      .send(PNG_BYTES);
    expect(img2.status).toBe(201);
    expect(img2.body.data.position).toBe(2);
    expect(img2.body.data.url).toMatch(/\.png$/);

    const img3 = await request(app)
      .post(`/api/v1/seller/products/${seller.productId}/images`)
      .set('Authorization', `Bearer ${seller.token}`)
      .set('Content-Type', 'image/webp')
      .send(WEBP_BYTES);
    expect(img3.status).toBe(201);
    expect(img3.body.data.position).toBe(3);
    expect(img3.body.data.url).toMatch(/\.webp$/);

    // Public product detail includes all 3 images in order
    const publicProduct = await request(app).get(`/api/v1/products/${seller.productId}`);
    expect(publicProduct.status).toBe(200);
    expect(publicProduct.body.data.images.map((i: { position: number }) => i.position)).toEqual([
      1, 2, 3,
    ]);

    // Serving the saved image returns bytes + safe headers
    const served = await request(app).get(img1.body.data.url);
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toMatch(/^image\/jpeg/);
    expect(served.headers['x-content-type-options']).toBe('nosniff');
    expect(served.headers['cache-control']).toMatch(/immutable/);
  });

  it('API-IMG-02: rejects invalid MIME type, spoofed bytes, mismatched MIME, empty file, and oversize image', async () => {
    const { app, createApprovedSellerWithProduct } = await setupImageTestApp(128);
    const seller = await createApprovedSellerWithProduct('9876542002', 'Asha');

    const svgPayload = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    const wrongType = await request(app)
      .post(`/api/v1/seller/products/${seller.productId}/images`)
      .set('Authorization', `Bearer ${seller.token}`)
      .set('Content-Type', 'image/svg+xml')
      .send(svgPayload);
    expect(wrongType.status).toBe(400);

    const gifType = await request(app)
      .post(`/api/v1/seller/products/${seller.productId}/images`)
      .set('Authorization', `Bearer ${seller.token}`)
      .set('Content-Type', 'image/gif')
      .send(Buffer.from('GIF89a'));
    expect(gifType.status).toBe(400);

    const spoofed = await request(app)
      .post(`/api/v1/seller/products/${seller.productId}/images`)
      .set('Authorization', `Bearer ${seller.token}`)
      .set('Content-Type', 'image/jpeg')
      .send(Buffer.from('plain text masquerading as jpeg'));
    expect(spoofed.status).toBe(400);

    const mismatch = await request(app)
      .post(`/api/v1/seller/products/${seller.productId}/images`)
      .set('Authorization', `Bearer ${seller.token}`)
      .set('Content-Type', 'image/jpeg')
      .send(PNG_BYTES);
    expect(mismatch.status).toBe(400);

    const empty = await request(app)
      .post(`/api/v1/seller/products/${seller.productId}/images`)
      .set('Authorization', `Bearer ${seller.token}`)
      .set('Content-Type', 'image/png')
      .send(Buffer.alloc(0));
    expect(empty.status).toBe(400);

    const oversize = await request(app)
      .post(`/api/v1/seller/products/${seller.productId}/images`)
      .set('Authorization', `Bearer ${seller.token}`)
      .set('Content-Type', 'image/jpeg')
      .send(Buffer.concat([JPEG_BYTES, Buffer.alloc(256)]));
    expect(oversize.status).toBe(413);
    expect(oversize.body.error.code).toBe('PAYLOAD_TOO_LARGE');

    // No images persisted on product
    const product = await request(app).get(`/api/v1/products/${seller.productId}`);
    expect(product.body.data.images).toHaveLength(0);
  });

  it('API-IMG-03: allows up to 8 images per product and rejects the 9th', async () => {
    const { app, imageStorage, createApprovedSellerWithProduct } = await setupImageTestApp();
    const seller = await createApprovedSellerWithProduct('9876542003', 'Priya');

    for (let i = 0; i < MAX_IMAGES_PER_PRODUCT; i += 1) {
      const res = await request(app)
        .post(`/api/v1/seller/products/${seller.productId}/images`)
        .set('Authorization', `Bearer ${seller.token}`)
        .set('Content-Type', 'image/jpeg')
        .send(JPEG_BYTES);
      expect(res.status).toBe(201);
      expect(res.body.data.position).toBe(i + 1);
    }

    // 9th via binary upload -> 409
    const ninthUpload = await request(app)
      .post(`/api/v1/seller/products/${seller.productId}/images`)
      .set('Authorization', `Bearer ${seller.token}`)
      .set('Content-Type', 'image/jpeg')
      .send(JPEG_BYTES);
    expect(ninthUpload.status).toBe(409);

    // 9th via owned URL attach -> 409
    const target = await imageStorage.createUploadTarget({
      folder: 'products',
      contentType: 'image/png',
    });
    const ninthAttach = await request(app)
      .post(`/api/v1/seller/products/${seller.productId}/images`)
      .set('Authorization', `Bearer ${seller.token}`)
      .send({ url: target.publicUrl });
    expect(ninthAttach.status).toBe(409);
  });

  it('API-IMG-04: rejects foreign URLs and accepts owned platform storage URLs with insertion position', async () => {
    const { app, imageStorage, createApprovedSellerWithProduct } = await setupImageTestApp();
    const seller = await createApprovedSellerWithProduct('9876542004', 'Sita');

    for (const badUrl of [
      'https://evil.example.com/dress.jpg',
      'https://evil.example.com/api/v1/media/11111111-2222-4333-8444-555555555555.jpg',
      'javascript:alert(1)',
      'data:image/png;base64,iVBORw0KGgo=',
      '/api/v1/media/../package.json',
      '/api/v1/media/11111111-2222-4333-8444-555555555555.jpg?x=1',
    ]) {
      const res = await request(app)
        .post(`/api/v1/seller/products/${seller.productId}/images`)
        .set('Authorization', `Bearer ${seller.token}`)
        .send({ url: badUrl });
      expect(res.status).toBe(400);
      expect(res.body.error.message).toMatch(/platform storage/i);
    }

    const first = await request(app)
      .post(`/api/v1/seller/products/${seller.productId}/images`)
      .set('Authorization', `Bearer ${seller.token}`)
      .set('Content-Type', 'image/png')
      .send(PNG_BYTES);
    expect(first.status).toBe(201);

    const target = await imageStorage.createUploadTarget({
      folder: 'products',
      contentType: 'image/webp',
    });
    const inserted = await request(app)
      .post(`/api/v1/seller/products/${seller.productId}/images`)
      .set('Authorization', `Bearer ${seller.token}`)
      .send({ url: target.publicUrl, position: 1 });
    expect(inserted.status).toBe(201);
    expect(inserted.body.data.position).toBe(1);

    const product = await request(app).get(`/api/v1/products/${seller.productId}`);
    expect(product.body.data.images.map((i: { id: number }) => i.id)).toEqual([
      inserted.body.data.id,
      first.body.data.id,
    ]);
  });

  it('API-IMG-05: supports reorder, delete with file cleanup, ownership isolation, RBAC, and safe media routing', async () => {
    const { app, storageDir, customerToken, createApprovedSellerWithProduct } =
      await setupImageTestApp();
    const sellerA = await createApprovedSellerWithProduct('9876542010', 'OwnerA');
    const sellerB = await createApprovedSellerWithProduct('9876542011', 'OwnerB');

    const img1 = await request(app)
      .post(`/api/v1/seller/products/${sellerA.productId}/images`)
      .set('Authorization', `Bearer ${sellerA.token}`)
      .set('Content-Type', 'image/jpeg')
      .send(JPEG_BYTES);
    const img2 = await request(app)
      .post(`/api/v1/seller/products/${sellerA.productId}/images`)
      .set('Authorization', `Bearer ${sellerA.token}`)
      .set('Content-Type', 'image/png')
      .send(PNG_BYTES);
    const id1 = img1.body.data.id as number;
    const id2 = img2.body.data.id as number;
    const filename1 = (img1.body.data.url as string).split('/').pop()!;

    // Reorder rejects incomplete/foreign lists
    expect(
      (
        await request(app)
          .put(`/api/v1/seller/products/${sellerA.productId}/images/order`)
          .set('Authorization', `Bearer ${sellerA.token}`)
          .send({ image_ids: [id1] })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .put(`/api/v1/seller/products/${sellerA.productId}/images/order`)
          .set('Authorization', `Bearer ${sellerA.token}`)
          .send({ image_ids: [id1, 9999] })
      ).status,
    ).toBe(400);

    // Valid reorder
    const reordered = await request(app)
      .put(`/api/v1/seller/products/${sellerA.productId}/images/order`)
      .set('Authorization', `Bearer ${sellerA.token}`)
      .send({ image_ids: [id2, id1] });
    expect(reordered.status).toBe(200);
    expect(reordered.body.data.map((i: { id: number }) => i.id)).toEqual([id2, id1]);

    // Seller B cannot upload, reorder, or delete Seller A's images
    expect(
      (
        await request(app)
          .post(`/api/v1/seller/products/${sellerA.productId}/images`)
          .set('Authorization', `Bearer ${sellerB.token}`)
          .set('Content-Type', 'image/jpeg')
          .send(JPEG_BYTES)
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .put(`/api/v1/seller/products/${sellerA.productId}/images/order`)
          .set('Authorization', `Bearer ${sellerB.token}`)
          .send({ image_ids: [id1, id2] })
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .delete(`/api/v1/seller/products/${sellerA.productId}/images/${id1}`)
          .set('Authorization', `Bearer ${sellerB.token}`)
      ).status,
    ).toBe(404);

    // Unauthenticated & customer blocked
    expect(
      (
        await request(app)
          .post(`/api/v1/seller/products/${sellerA.productId}/images`)
          .set('Content-Type', 'image/jpeg')
          .send(JPEG_BYTES)
      ).status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .post(`/api/v1/seller/products/${sellerA.productId}/images`)
          .set('Authorization', `Bearer ${customerToken}`)
          .set('Content-Type', 'image/jpeg')
          .send(JPEG_BYTES)
      ).status,
    ).toBe(403);

    // Delete img1 removes file from disk and normalizes img2 position to 1
    const afterDelete = await request(app)
      .delete(`/api/v1/seller/products/${sellerA.productId}/images/${id1}`)
      .set('Authorization', `Bearer ${sellerA.token}`);
    expect(afterDelete.status).toBe(200);
    expect(afterDelete.body.data).toHaveLength(1);
    expect(afterDelete.body.data[0].id).toBe(id2);
    expect(afterDelete.body.data[0].position).toBe(1);
    await expect(stat(path.join(storageDir, filename1))).rejects.toThrow();

    // Missing image & unsafe media filenames return 404
    expect(
      (
        await request(app)
          .delete(`/api/v1/seller/products/${sellerA.productId}/images/${id1}`)
          .set('Authorization', `Bearer ${sellerA.token}`)
      ).status,
    ).toBe(404);
    expect((await request(app).get('/api/v1/media/not-a-valid-uuid.jpg')).status).toBe(404);
    expect(
      (await request(app).get('/api/v1/media/11111111-2222-4333-8444-555555555555.jpg')).status,
    ).toBe(404);
  });

  it('API-IMG-06: normalizes image/jpg header and replaces an existing image in-place preserving primary position and cleaning up the old file', async () => {
    const { app, storageDir, createApprovedSellerWithProduct } = await setupImageTestApp(128);
    const sellerA = await createApprovedSellerWithProduct('9876542020', 'ReplaceOwner');
    const sellerB = await createApprovedSellerWithProduct('9876542021', 'OtherSeller');

    // image/jpg header accepted for valid JPEG bytes
    const jpgUpload = await request(app)
      .post(`/api/v1/seller/products/${sellerA.productId}/images`)
      .set('Authorization', `Bearer ${sellerA.token}`)
      .set('Content-Type', 'image/jpg')
      .send(JPEG_BYTES);
    expect(jpgUpload.status).toBe(201);
    expect(jpgUpload.body.data.position).toBe(1);
    const oldFilename = (jpgUpload.body.data.url as string).split('/').pop()!;
    const imgId = jpgUpload.body.data.id as number;

    const secondUpload = await request(app)
      .post(`/api/v1/seller/products/${sellerA.productId}/images`)
      .set('Authorization', `Bearer ${sellerA.token}`)
      .set('Content-Type', 'image/png')
      .send(PNG_BYTES);
    expect(secondUpload.status).toBe(201);

    // Other seller cannot replace Seller A's image
    const crossTenant = await request(app)
      .put(`/api/v1/seller/products/${sellerA.productId}/images/${imgId}`)
      .set('Authorization', `Bearer ${sellerB.token}`)
      .set('Content-Type', 'image/webp')
      .send(WEBP_BYTES);
    expect(crossTenant.status).toBe(404);

    // Spoofed/oversized replacements are rejected without losing the old file
    const badReplace = await request(app)
      .put(`/api/v1/seller/products/${sellerA.productId}/images/${imgId}`)
      .set('Authorization', `Bearer ${sellerA.token}`)
      .set('Content-Type', 'image/jpeg')
      .send(Buffer.from('not-a-real-image'));
    expect(badReplace.status).toBe(400);
    await expect(stat(path.join(storageDir, oldFilename))).resolves.toBeDefined();

    const oversizedReplace = await request(app)
      .put(`/api/v1/seller/products/${sellerA.productId}/images/${imgId}`)
      .set('Authorization', `Bearer ${sellerA.token}`)
      .set('Content-Type', 'image/webp')
      .send(Buffer.concat([WEBP_BYTES, Buffer.alloc(200)]));
    expect(oversizedReplace.status).toBe(413);

    // Valid replace preserves ID and primary position 1 and deletes old file from disk
    const replaced = await request(app)
      .put(`/api/v1/seller/products/${sellerA.productId}/images/${imgId}`)
      .set('Authorization', `Bearer ${sellerA.token}`)
      .set('Content-Type', 'image/webp')
      .send(WEBP_BYTES);
    expect(replaced.status).toBe(200);
    expect(replaced.body.data.id).toBe(imgId);
    expect(replaced.body.data.position).toBe(1);
    expect(replaced.body.data.url).toMatch(/\.webp$/);
    expect(replaced.body.data.url).not.toBe(jpgUpload.body.data.url);

    await expect(stat(path.join(storageDir, oldFilename))).rejects.toThrow();

    const detail = await request(app).get(`/api/v1/products/${sellerA.productId}`);
    expect(detail.body.data.images).toHaveLength(2);
    expect(detail.body.data.images[0].url).toBe(replaced.body.data.url);
    expect(detail.body.data.images[0].position).toBe(1);
  });
});
