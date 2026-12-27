import { describe, expect, it, vi } from 'vitest';
import {
  CommerceWebMcpAbortError,
  defineCommerceSeoConfig,
  registerCommerceWebMcp,
  type WebMcpModelContext,
  type WebMcpToolDefinition,
} from '../webmcp/index.ts';

function createFakeModelContext() {
  const registered = new Map<string, WebMcpToolDefinition>();
  const modelContext: WebMcpModelContext = {
    registerTool: vi.fn((tool: WebMcpToolDefinition) => {
      registered.set(tool.name, tool);
      return {
        unregister: () => {
          registered.delete(tool.name);
        },
      };
    }),
    unregisterTool: vi.fn((name: string) => {
      registered.delete(name);
    }),
  };
  return { modelContext, registered };
}

describe('Commerce Engine WebMCP integration (ce-ai)', () => {
  it('UNIT-WEBMCP-01: validates siteUrl origin and rejects sub-paths, non-http schemes, credentials, and queries', () => {
    expect(() => defineCommerceSeoConfig({ siteUrl: 'https://mystylecloset.in' })).not.toThrow();
    expect(() => defineCommerceSeoConfig({ siteUrl: 'http://localhost:3000/' })).not.toThrow();

    expect(() => defineCommerceSeoConfig({ siteUrl: 'ftp://mystylecloset.in' })).toThrow(
      RangeError,
    );
    expect(() =>
      defineCommerceSeoConfig({ siteUrl: 'https://user:pass@mystylecloset.in' }),
    ).toThrow(RangeError);
    expect(() => defineCommerceSeoConfig({ siteUrl: 'https://mystylecloset.in/shop' })).toThrow(
      RangeError,
    );
    expect(() => defineCommerceSeoConfig({ siteUrl: 'https://mystylecloset.in?a=1' })).toThrow(
      RangeError,
    );
    expect(() => defineCommerceSeoConfig({ siteUrl: 'not-a-url' })).toThrow(RangeError);
  });

  it('UNIT-WEBMCP-02: supports bidirectional product route resolution and blocks untrusted origins', () => {
    const seo = defineCommerceSeoConfig({
      siteUrl: 'https://mystylecloset.in',
      allowedExternalOrigins: ['https://cdn.mystylecloset.in'],
    });

    expect(seo.routes.product({ id: 42 })).toBe('#products/42');
    expect(seo.routes.product({ id: 42 }, { absolute: true })).toBe(
      'https://mystylecloset.in/#products/42',
    );
    expect(seo.resolveProductRoute('#products/42')).toEqual({ kind: 'product', productId: 42 });
    expect(seo.resolveProductRoute('https://mystylecloset.in/#products/42')).toEqual({
      kind: 'product',
      productId: 42,
    });
    expect(seo.resolveProductRoute('/unknown/path')).toBeNull();
    expect(seo.resolveProductRoute('https://evil.example.com/#products/42')).toBeNull();

    expect(seo.isAllowedNavigationTarget('#products/42')).toBe(true);
    expect(seo.isAllowedNavigationTarget('/collections')).toBe(true);
    expect(seo.isAllowedNavigationTarget('//evil.example.com')).toBe(false);
    expect(seo.isAllowedNavigationTarget('javascript:alert(1)')).toBe(false);
    expect(seo.isAllowedNavigationTarget('https://evil.example.com/checkout')).toBe(false);
    expect(seo.isAllowedNavigationTarget('https://cdn.mystylecloset.in/lookbook')).toBe(true);
  });

  it('UNIT-WEBMCP-03: registers capability-gated tools (<= 15) and enforces strict safety boundaries (no payment/checkout/credentials)', async () => {
    const { modelContext, registered } = createFakeModelContext();
    const events: string[] = [];

    const reg = await registerCommerceWebMcp({
      siteUrl: 'https://mystylecloset.in',
      modelContext,
      onDiagnostic: (ev) => events.push(ev.code),
      adapters: {
        searchProducts: async () => ({ products: [], total: 0 }),
        getProduct: async (id) => ({ id, title: 'Silk Anarkali' }),
        getVariant: async (id) => ({ product_id: id, available: true }),
        browseStore: async () => ({ categories: [] }),
        getCart: async () => ({ items: [], item_count: 0 }),
        addToCart: async (variantId, quantity) => ({ variantId, quantity }),
        setCartItemQuantity: async (variantId, quantity) => ({ variantId, quantity }),
        removeFromCart: async (variantId) => ({ removed: variantId }),
        getSessionState: () => ({ authenticated: true, role: 'customer', userName: 'Aarohi' }),
        navigateTo: vi.fn(),
        openProduct: vi.fn(),
        listOrders: async () => [{ id: 101, status: 'CONFIRMED' }],
      },
    });

    expect(reg).not.toBeNull();
    expect(reg!.registeredTools.length).toBeLessThanOrEqual(15);
    expect(reg!.registeredTools.length).toBe(15);
    expect(events.filter((code) => code === 'registered').length).toBe(15);
    expect(events).toContain('registered:15');
    expect(registered.get('open_login')?.description).toMatch(/never ask.*password.*otp/i);

    // Prohibited capabilities must NEVER be exposed as WebMCP tools
    for (const forbidden of [
      'place_order',
      'submit_checkout',
      'initiate_payment',
      'complete_payment',
      'set_shipping_address',
      'login_with_password',
      'verify_otp',
    ]) {
      expect(registered.has(forbidden)).toBe(false);
    }

    // Cart bounds & policies work cleanly
    await expect(
      registered.get('add_to_cart')!.execute({ variant_id: 1, quantity: 99 }),
    ).rejects.toThrow(RangeError);
    await expect(
      registered.get('set_cart_item_quantity')!.execute({ variant_id: 1, quantity: 0 }),
    ).resolves.toEqual({ variantId: 1, quantity: 0 });

    const invalidRoute = await registered.get('get_product')!.execute({ url: '#invalid-route' });
    expect(invalidRoute).toEqual(expect.objectContaining({ error: 'route_not_found' }));

    const policyRes = (await registered
      .get('search_shop_policies_and_faqs')!
      .execute({ query: '50% advance' })) as { policies: Array<{ id: string }> };
    expect(policyRes.policies.some((p) => p.id === 'custom-stitching-payment')).toBe(true);

    await reg!.abort();
    expect(registered.size).toBe(0);
  });

  it('UNIT-WEBMCP-04: serializes Strict Mode remounts, supports AbortController cancellation, and rolls back on registration errors', async () => {
    const controller = new AbortController();
    controller.abort();
    const { modelContext } = createFakeModelContext();

    await expect(
      registerCommerceWebMcp({
        siteUrl: 'https://mystylecloset.in',
        modelContext,
        signal: controller.signal,
        adapters: {
          getSessionState: () => ({ authenticated: false, role: 'guest', userName: null }),
        },
      }),
    ).rejects.toBeInstanceOf(CommerceWebMcpAbortError);

    // Partial failure triggers complete rollback of earlier registered tools
    const unregSpy = vi.fn();
    let callCount = 0;
    const flakyContext: WebMcpModelContext = {
      registerTool: () => {
        callCount += 1;
        if (callCount === 2) {
          throw new Error('Browser rejected second tool');
        }
        return { unregister: unregSpy };
      },
    };

    const diagCodes: string[] = [];
    await expect(
      registerCommerceWebMcp({
        siteUrl: 'https://mystylecloset.in',
        modelContext: flakyContext,
        diagnostics: (e) => diagCodes.push(e.code),
        adapters: {
          searchProducts: async () => ({ products: [], total: 0 }),
          getProduct: async () => null,
        },
      }),
    ).rejects.toThrow(/Browser rejected second tool/);
    expect(unregSpy).toHaveBeenCalledTimes(1);
    expect(diagCodes).toContain('rollback');

    // React Strict Mode serialized remount: pass 1 aborts via signal, pass 2 finishes cleanly without duplicate tool error
    const strictMap = new Map<string, WebMcpToolDefinition>();
    const strictContext: WebMcpModelContext = {
      registerTool: async (tool) => {
        await new Promise((r) => setTimeout(r, 2));
        if (strictMap.has(tool.name)) {
          throw new Error(`InvalidStateError: Duplicate tool name ${tool.name}`);
        }
        strictMap.set(tool.name, tool);
        return {
          unregister: () => {
            strictMap.delete(tool.name);
          },
        };
      },
    };
    const c1 = new AbortController();
    const pass1 = registerCommerceWebMcp({
      siteUrl: 'https://mystylecloset.in',
      modelContext: strictContext,
      signal: c1.signal,
      adapters: { searchProducts: async () => ({ products: [], total: 0 }) },
    }).catch((err: unknown) => {
      if (err instanceof CommerceWebMcpAbortError) return null;
      throw err;
    });
    c1.abort();
    const pass2 = registerCommerceWebMcp({
      siteUrl: 'https://mystylecloset.in',
      modelContext: strictContext,
      adapters: { searchProducts: async () => ({ products: [], total: 0 }) },
    });
    const [r1, r2] = await Promise.all([pass1, pass2]);
    expect(r1).toBeNull();
    expect(r2).not.toBeNull();
    expect(strictMap.has('search_products')).toBe(true);
    await r2!.abort();

    // Graceful no-op with diagnostic when browser has no WebMCP context
    const unsupportedEvents: string[] = [];
    const none = await registerCommerceWebMcp({
      siteUrl: 'https://mystylecloset.in',
      modelContext: null,
      diagnostics: (e) => unsupportedEvents.push(e.code),
      adapters: {},
    });
    expect(none).toBeNull();
    expect(unsupportedEvents).toEqual(['unsupported']);
  });
});
