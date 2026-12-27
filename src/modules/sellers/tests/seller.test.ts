import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../../app.ts';
import { createInMemoryRepositories, ForbiddenError } from '../../../shared/index.ts';
import { pickAuthRepositories } from '../../auth/repository/auth.repository.ts';
import { AuthService } from '../../auth/service/auth.service.ts';
import { hashPassword } from '../../auth/service/crypto.ts';
import { FakeOtpProvider } from '../../auth/service/otp.provider.ts';
import { pickSellerRepositories } from '../repository/seller.repository.ts';
import {
  RepositoryNotificationHook,
  type SellerStatusNotificationEvent,
} from '../service/notification.hook.ts';
import { SellerService } from '../service/seller.service.ts';

async function setupSellerTestApp() {
  const repos = createInMemoryRepositories();
  const events: SellerStatusNotificationEvent[] = [];
  const baseHook = new RepositoryNotificationHook(repos.notifications);
  const sellerService = new SellerService({
    repos: pickSellerRepositories(repos),
    notificationHook: {
      async onSellerStatusChanged(event) {
        events.push(event);
        await baseHook.onSellerStatusChanged(event);
      },
    },
  });
  const authService = new AuthService({
    repos: pickAuthRepositories(repos),
    otpProvider: new FakeOtpProvider(),
    config: {
      tokenSecret: 'test-secret-for-seller-module-tests',
      accessTokenTtlSeconds: 900,
      refreshTokenTtlSeconds: 604_800,
      otpTtlSeconds: 300,
      otpMaxAttempts: 3,
      loginMaxAttempts: 5,
      loginLockoutMs: 900_000,
    },
  });
  const app = createApp({ repositories: repos, authService, sellerService });

  // Provision admin directly via repository (never via public registration)
  await repos.users.create({
    role: 'admin',
    name: 'Platform Admin',
    phone: '9000000000',
    email: 'admin@example.com',
    password_hash: hashPassword('AdminPass123!'),
    status: 'active',
  });
  const adminLogin = await request(app).post('/api/v1/auth/login').send({
    email: 'admin@example.com',
    password: 'AdminPass123!',
  });

  const registerSeller = async (name: string, email: string) => {
    const res = await request(app).post('/api/v1/auth/register').send({
      name,
      email: email.includes('@') ? email : `${email}@example.com`,
      password: 'Password123!',
      role: 'seller',
    });
    return {
      userId: res.body.data.user.id as number,
      token: res.body.data.accessToken as string,
    };
  };

  return {
    app,
    repos,
    events,
    sellerService,
    adminToken: adminLogin.body.data.accessToken as string,
    registerSeller,
  };
}

describe('Seller onboarding and approval (Stage 7 — SEL-01, WF 1/4, DB 5)', () => {
  it('API-SEL-01: onboards seller & shop (GSTIN optional, bank masked) and validates GSTIN/PAN/UPI/URL', async () => {
    const { app, registerSeller } = await setupSellerTestApp();
    const seller = await registerSeller('Kavya Silk', '9876500001');

    const badGstin = await request(app)
      .post('/api/v1/sellers/onboarding')
      .set('Authorization', `Bearer ${seller.token}`)
      .send({
        legal_name: 'Kavya Silk House',
        shop_name: 'Kavya Boutique',
        city: 'Gokak',
        address: 'Main Market Road',
        gstin: 'INVALID',
      });
    expect(badGstin.status).toBe(400);

    const badUrl = await request(app)
      .post('/api/v1/sellers/onboarding')
      .set('Authorization', `Bearer ${seller.token}`)
      .send({
        legal_name: 'Kavya Silk House',
        shop_name: 'Kavya Boutique',
        city: 'Gokak',
        address: 'Main Market Road',
        logo_url: 'javascript:alert(1)',
      });
    expect(badUrl.status).toBe(400);

    const onboard = await request(app)
      .post('/api/v1/sellers/onboarding')
      .set('Authorization', `Bearer ${seller.token}`)
      .send({
        legal_name: 'Kavya Silk House',
        shop_name: 'Kavya Boutique',
        city: 'Gokak',
        address: 'Main Market Road',
        gstin: '29ABCDE1234F1Z5',
        pan: 'ABCDE1234F',
        account_ref: '123456789012',
        upi_id: 'kavya@upi',
        logo_url: 'https://cdn.example.com/kavya.png',
      });
    expect(onboard.status).toBe(201);
    expect(onboard.body.data.seller.status).toBe('pending');
    expect(onboard.body.data.shops[0].active).toBe(false);
    expect(onboard.body.data.bank_account.account_ref_masked).toBe('****9012');
    expect(onboard.body.data.bank_account.account_ref).toBeUndefined();

    // Also allow onboarding without GSTIN (optional)
    const seller2 = await registerSeller('Simple Shop', '9876500002');
    const noGstin = await request(app)
      .post('/api/v1/sellers/onboarding')
      .set('Authorization', `Bearer ${seller2.token}`)
      .send({
        legal_name: 'Simple Shop Owner',
        shop_name: 'Simple Ethnic',
        city: 'Gokak',
        address: 'Bus Stand Road',
      });
    expect(noGstin.status).toBe(201);
    expect(noGstin.body.data.seller.gstin).toBeNull();
    expect(noGstin.body.data.bank_account).toBeNull();
  });

  it('API-SEL-02: admin approves seller -> active shop, audit log, notification event, and status history', async () => {
    const { app, repos, events, adminToken, registerSeller } = await setupSellerTestApp();
    const seller = await registerSeller('Kavya Silk', '9876500001');

    const onboard = await request(app)
      .post('/api/v1/sellers/onboarding')
      .set('Authorization', `Bearer ${seller.token}`)
      .send({
        legal_name: 'Kavya Silk House',
        shop_name: 'Kavya Boutique',
        city: 'Gokak',
        address: 'Main Market Road',
      });
    const sellerId = onboard.body.data.seller.id;

    const approve = await request(app)
      .post(`/api/v1/admin/sellers/${sellerId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(approve.status).toBe(200);
    expect(approve.body.data.seller.status).toBe('approved');
    expect(approve.body.data.shops[0].active).toBe(true);

    // Notification event fired & persisted
    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({
      userId: seller.userId,
      sellerId,
      status: 'approved',
      reason: null,
    });
    expect(await repos.notifications.count()).toBe(1);

    // Audit log recorded
    const audits = await repos.audit_logs.findWhere(
      (a) => a.entity === 'sellers' && a.action === 'seller_approved',
    );
    expect(audits).toHaveLength(1);

    // Status history visible to seller & admin
    const myHistory = await request(app)
      .get('/api/v1/sellers/me/status-history')
      .set('Authorization', `Bearer ${seller.token}`);
    expect(myHistory.status).toBe(200);
    expect(myHistory.body.data.at(-1).to_status).toBe('approved');

    // Redundant approve returns 409 conflict
    const dupApprove = await request(app)
      .post(`/api/v1/admin/sellers/${sellerId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dupApprove.status).toBe(409);
  });

  it('API-SEL-03: admin rejects with reason (required), seller notified and can resubmit to pending', async () => {
    const { app, events, adminToken, registerSeller } = await setupSellerTestApp();
    const seller = await registerSeller('New Boutique', '9876500003');

    const onboard = await request(app)
      .post('/api/v1/sellers/onboarding')
      .set('Authorization', `Bearer ${seller.token}`)
      .send({
        legal_name: 'New Boutique',
        shop_name: 'New Boutique Shop',
        city: 'Gokak',
        address: 'College Road',
      });
    const sellerId = onboard.body.data.seller.id;

    // Missing reason returns 400
    const noReason = await request(app)
      .post(`/api/v1/admin/sellers/${sellerId}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(noReason.status).toBe(400);

    const rejected = await request(app)
      .post(`/api/v1/admin/sellers/${sellerId}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Incomplete shop address proof' });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data.seller.status).toBe('rejected');
    expect(rejected.body.data.shops[0].active).toBe(false);
    expect(events.at(-1)?.reason).toBe('Incomplete shop address proof');

    // Resubmitting moves rejected seller back to pending
    const resub = await request(app)
      .post('/api/v1/sellers/onboarding')
      .set('Authorization', `Bearer ${seller.token}`)
      .send({
        legal_name: 'New Boutique Updated',
        shop_name: 'New Boutique Shop',
        city: 'Gokak',
        address: 'College Road, Building 12',
      });
    expect(resub.status).toBe(201);
    expect(resub.body.data.seller.status).toBe('pending');
  });

  it('API-SEL-04: unapproved and suspended sellers cannot list products; suspended seller products disappear from public views', async () => {
    const { app, repos, sellerService, adminToken, registerSeller } = await setupSellerTestApp();
    const seller = await registerSeller('Rose Studio', '9876500004');

    const onboard = await request(app)
      .post('/api/v1/sellers/onboarding')
      .set('Authorization', `Bearer ${seller.token}`)
      .send({
        legal_name: 'Rose Studio',
        shop_name: 'Rose Ethnic Wear',
        city: 'Gokak',
        address: 'Fort Road',
      });
    const sellerId = onboard.body.data.seller.id;
    const shopId = onboard.body.data.shops[0].id;

    // Pending seller cannot list products
    await expect(sellerService.assertCanListProducts(seller.userId, shopId)).rejects.toThrow(
      ForbiddenError,
    );

    // Seed an active product under the shop to prove public visibility obeys DB §10 rule 1
    const cat = await repos.categories.create({
      parent_id: null,
      name: 'Kurtis',
      slug: 'kurtis',
    });
    const product = await repos.products.create({
      shop_id: shopId,
      category_id: cat.id,
      title: 'Rose Kurti',
      description: 'Soft cotton kurti',
      price_paise: 119000,
      mrp_paise: 149000,
      gst_percent: 5,
      stitching_available: false,
      status: 'active',
    });

    // Hidden while pending
    expect(await sellerService.isShopPubliclyVisible(shopId)).toBe(false);
    expect(await sellerService.listPubliclyVisibleProducts()).toHaveLength(0);

    // Approve -> seller can list AND product is publicly visible
    await request(app)
      .post(`/api/v1/admin/sellers/${sellerId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect((await sellerService.assertCanListProducts(seller.userId, shopId)).id).toBe(shopId);
    expect(await sellerService.isShopPubliclyVisible(shopId)).toBe(true);
    expect((await sellerService.listPubliclyVisibleProducts()).map((p) => p.id)).toEqual([
      product.id,
    ]);

    // Suspend -> seller blocked from listing AND product disappears from public view
    const suspendRes = await request(app)
      .post(`/api/v1/admin/sellers/${sellerId}/suspend`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Stock policy violation' });
    expect(suspendRes.status).toBe(200);
    expect(suspendRes.body.data.seller.status).toBe('suspended');
    expect(suspendRes.body.data.shops[0].active).toBe(false);

    await expect(sellerService.assertCanListProducts(seller.userId, shopId)).rejects.toThrow(
      ForbiddenError,
    );
    expect(await sellerService.isShopPubliclyVisible(shopId)).toBe(false);
    expect(await sellerService.listPubliclyVisibleProducts()).toHaveLength(0);

    // Admin filter by status works
    const suspendedList = await request(app)
      .get('/api/v1/admin/sellers?status=suspended')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(suspendedList.status).toBe(200);
    expect(suspendedList.body.data).toHaveLength(1);
    expect(suspendedList.body.data[0].seller.id).toBe(sellerId);

    // Reactivate -> product returns to public view
    await request(app)
      .post(`/api/v1/admin/sellers/${sellerId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(await sellerService.listPubliclyVisibleProducts()).toHaveLength(1);
  });

  it('API-SEL-05: supports seller overview, adding second shop, RBAC checks, and invalid ID/filter errors', async () => {
    const { app, adminToken, registerSeller } = await setupSellerTestApp();
    const seller = await registerSeller('Multi Shop', '9876500005');

    await request(app)
      .post('/api/v1/sellers/onboarding')
      .set('Authorization', `Bearer ${seller.token}`)
      .send({
        legal_name: 'Multi Shop Owner',
        shop_name: 'Branch One',
        city: 'Gokak',
        address: 'Road 1',
      });

    const shop2 = await request(app)
      .post('/api/v1/sellers/shops')
      .set('Authorization', `Bearer ${seller.token}`)
      .send({
        name: 'Branch Two',
        city: 'Belagavi',
        address: 'Road 2',
      });
    expect(shop2.status).toBe(201);

    const me = await request(app)
      .get('/api/v1/sellers/me')
      .set('Authorization', `Bearer ${seller.token}`);
    expect(me.status).toBe(200);
    expect(me.body.data.shops).toHaveLength(2);

    // Seller cannot call admin routes
    expect(
      (
        await request(app)
          .get('/api/v1/admin/sellers')
          .set('Authorization', `Bearer ${seller.token}`)
      ).status,
    ).toBe(403);

    // Customer cannot call seller or admin routes
    const cust = await request(app).post('/api/v1/auth/register').send({
      name: 'Customer',
      email: 'customer-seller-test@example.com',
      password: 'Password123!',
    });
    expect(
      (
        await request(app)
          .get('/api/v1/sellers/me')
          .set('Authorization', `Bearer ${cust.body.data.accessToken}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/api/v1/admin/sellers')
          .set('Authorization', `Bearer ${cust.body.data.accessToken}`)
      ).status,
    ).toBe(403);

    // Admin validation checks
    expect(
      (
        await request(app)
          .get('/api/v1/admin/sellers?status=bogus')
          .set('Authorization', `Bearer ${adminToken}`)
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .post('/api/v1/admin/sellers/abc/approve')
          .set('Authorization', `Bearer ${adminToken}`)
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .post('/api/v1/admin/sellers/9999/approve')
          .set('Authorization', `Bearer ${adminToken}`)
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .get('/api/v1/admin/sellers/1/status-history')
          .set('Authorization', `Bearer ${adminToken}`)
      ).status,
    ).toBe(200);
  });

  it('API-SELL-02: GET /api/v1/sellers/directory lists approved boutiques with active product counts and supports q/city filters', async () => {
    const { app, repos, adminToken, registerSeller } = await setupSellerTestApp();
    const approved = await registerSeller('Asha Silks', '9111111112');
    const pending = await registerSeller('Pending Looms', '9111111113');

    const onboardApproved = await request(app)
      .post('/api/v1/sellers/onboarding')
      .set('Authorization', `Bearer ${approved.token}`)
      .send({
        legal_name: 'Asha Silks Private Ltd',
        shop_name: 'Asha Flagship',
        city: 'Gokak',
        address: 'MG Road 14',
      })
      .expect(201);

    await request(app)
      .post('/api/v1/sellers/onboarding')
      .set('Authorization', `Bearer ${pending.token}`)
      .send({
        legal_name: 'Pending Looms Co',
        shop_name: 'Pending Store',
        city: 'Belagavi',
        address: 'Station Road 2',
      })
      .expect(201);

    await request(app)
      .post(`/api/v1/admin/sellers/${onboardApproved.body.data.seller.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const shopId = onboardApproved.body.data.shops[0].id as number;
    const category = await repos.categories.create({
      name: 'Sarees',
      slug: 'sarees',
      parent_id: null,
    });
    await repos.products.create({
      shop_id: shopId,
      category_id: category.id,
      title: 'Silk Saree',
      description: 'Pure silk',
      price_paise: 400_000,
      mrp_paise: 500_000,
      gst_percent: 18,
      stitching_available: true,
      status: 'active',
    });

    const allRes = await request(app).get('/api/v1/sellers/directory').expect(200);
    expect(allRes.body.data).toHaveLength(1);
    expect(allRes.body.data[0].legal_name).toBe('Asha Silks Private Ltd');
    expect(allRes.body.data[0].shops[0].active_product_count).toBe(1);

    const cityMiss = await request(app).get('/api/v1/sellers/directory?city=Pune').expect(200);
    expect(cityMiss.body.data).toHaveLength(0);

    const qMiss = await request(app).get('/api/v1/sellers/directory?q=Nonexistent').expect(200);
    expect(qMiss.body.data).toHaveLength(0);

    const qMatch = await request(app)
      .get('/api/v1/sellers/directory?city=Gokak&q=Flagship')
      .expect(200);
    expect(qMatch.body.data).toHaveLength(1);
  });
});
