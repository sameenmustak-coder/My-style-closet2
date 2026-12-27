import { defineCommerceSeoConfig, type ValidatedCommerceSeoConfig } from './commerceSeoRoutes.ts';

export class CommerceWebMcpAbortError extends Error {
  constructor(message = 'Commerce WebMCP registration aborted') {
    super(message);
    this.name = 'CommerceWebMcpAbortError';
  }
}

export interface WebMcpToolSchema {
  type: 'object';
  properties: Record<string, Record<string, unknown>>;
  required?: readonly string[];
  additionalProperties?: boolean;
}

export interface WebMcpToolDefinition<TInput = Record<string, unknown>> {
  name: string;
  description: string;
  inputSchema: WebMcpToolSchema;
  readOnlyHint?: boolean;
  execute: (input: TInput) => Promise<unknown> | unknown;
}

export interface WebMcpRegistrationHandle {
  unregister?: () => void | Promise<void>;
}

export interface WebMcpModelContext {
  registerTool: (
    tool: WebMcpToolDefinition<any>,
  ) =>
    | WebMcpRegistrationHandle
    | void
    | (() => void)
    | Promise<WebMcpRegistrationHandle | void | (() => void)>;
  unregisterTool?: (name: string) => void | Promise<void>;
}

export type WebMcpDiagnosticCode =
  'unsupported' | 'registered' | `registered:${number}` | 'rollback' | 'aborted';

export interface WebMcpDiagnosticEvent {
  code: WebMcpDiagnosticCode;
  tool?: string;
  message?: string;
  detail?: string;
}

export interface CommerceWebMcpCapabilities {
  catalog?: boolean;
  cart?: boolean;
  session?: boolean;
  navigation?: boolean;
  orders?: boolean;
  policies?: boolean;
}

export interface CommerceWebMcpProductSummary {
  id: number;
  title: string;
  price_paise: number;
  mrp_paise: number;
  stitching_available: boolean;
  category_name?: string;
  shop_name?: string;
  in_stock?: boolean;
  url: string;
}

export interface CommerceWebMcpAdapters {
  searchProducts?: (params: {
    q?: string;
    category_id?: number;
    min_price_paise?: number;
    max_price_paise?: number;
    size?: string;
    colour?: string;
    stitching_available?: boolean;
    limit?: number;
  }) => Promise<{ products: CommerceWebMcpProductSummary[]; total: number }>;
  getProduct?: (productId: number) => Promise<Record<string, unknown> | null>;
  getVariant?: (
    productId: number,
    options?: { size?: string; colour?: string; variant_id?: number },
  ) => Promise<Record<string, unknown> | null>;
  browseStore?: (view: 'home' | 'categories' | 'tailors' | 'studio') => Promise<unknown>;
  getCart?: () => Promise<Record<string, unknown>>;
  addToCart?: (variantId: number, quantity: number) => Promise<Record<string, unknown>>;
  setCartItemQuantity?: (variantId: number, quantity: number) => Promise<Record<string, unknown>>;
  removeFromCart?: (variantId: number) => Promise<Record<string, unknown>>;
  getSessionState?: () => {
    authenticated: boolean;
    role: string;
    userName: string | null;
  };
  navigateTo?: (
    target:
      | 'home'
      | 'products'
      | 'categories'
      | 'tailors'
      | 'studio'
      | 'cart'
      | 'checkout'
      | 'login'
      | 'orders',
  ) => void | Promise<void>;
  openProduct?: (productId: number) => void | Promise<void>;
  listOrders?: () => Promise<Array<Record<string, unknown>>>;
}

export interface RegisterCommerceWebMcpConfig {
  siteUrl: string;
  allowedExternalOrigins?: readonly string[];
  seoConfig?: ValidatedCommerceSeoConfig;
  capabilities?: CommerceWebMcpCapabilities;
  adapters: CommerceWebMcpAdapters;
  signal?: AbortSignal;
  diagnostics?: (event: WebMcpDiagnosticEvent) => void;
  onDiagnostic?: (event: WebMcpDiagnosticEvent) => void;
  modelContext?: WebMcpModelContext | null;
}

export interface CommerceWebMcpRegistration {
  readonly registeredTools: readonly string[];
  abort: () => Promise<void>;
}

const MAX_WEBMCP_TOOLS = 15;
const MAX_CART_ADD_QTY = 10;
const MAX_CART_SET_QTY = 20;

const SHOP_POLICIES_AND_FAQS = [
  {
    id: 'custom-stitching-payment',
    topic: 'Custom Stitching Advance & Balance Payment',
    summary:
      'Accepted custom stitching orders collect a 50% advance payment at confirmation and the remaining 50% balance once tailoring reaches READY status before final dispatch.',
  },
  {
    id: 'cod-eligibility',
    topic: 'Cash on Delivery (COD) Policy',
    summary:
      'Cash on Delivery is available on eligible ready-made orders below the platform COD limit. Custom tailoring orders require prepaid advance settlement.',
  },
  {
    id: 'returns-and-rework',
    topic: 'Returns & Free Alteration / Rework Policy',
    summary:
      'Ready-made garments support condition-checked returns within the return window after delivery. Custom stitched garments are covered by tailor alteration and rework support for fit adjustments.',
  },
  {
    id: 'verified-reviews',
    topic: 'Verified Buyer Reviews',
    summary:
      'Only customers who have purchased and confirmed/received a product may submit a product rating and review.',
  },
  {
    id: 'shipping-and-sellers',
    topic: 'Multi-Vendor Split Checkout & Shipping',
    summary:
      'Items from multiple approved boutiques are automatically split into separate seller shipments at checkout so each shop fulfills directly.',
  },
] as const;

let registrationQueue: Promise<void> = Promise.resolve();

function resolveRuntimeModelContext(
  override?: WebMcpModelContext | null,
): WebMcpModelContext | null {
  if (override !== undefined) {
    return override;
  }
  if (typeof document !== 'undefined') {
    const docAny = document as unknown as { modelContext?: WebMcpModelContext };
    if (docAny.modelContext && typeof docAny.modelContext.registerTool === 'function') {
      return docAny.modelContext;
    }
  }
  if (typeof navigator !== 'undefined') {
    const navAny = navigator as unknown as { modelContext?: WebMcpModelContext };
    if (navAny.modelContext && typeof navAny.modelContext.registerTool === 'function') {
      return navAny.modelContext;
    }
  }
  return null;
}

function assertPositiveInt(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw new RangeError(`${label} must be a positive integer.`);
  }
  return value;
}

function buildCapabilityTools(
  config: RegisterCommerceWebMcpConfig,
  seo: ValidatedCommerceSeoConfig,
): WebMcpToolDefinition[] {
  const caps = config.capabilities ?? {};
  const { adapters } = config;
  const tools: WebMcpToolDefinition[] = [];

  if (caps.catalog !== false) {
    if (adapters.searchProducts) {
      tools.push({
        name: 'search_products',
        description:
          'Search active MY STYLE CLOSET dresses, ethnic wear, and boutique items by keyword, price range, size, colour, or custom stitching availability.',
        readOnlyHint: true,
        inputSchema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            q: { type: 'string', description: 'Search keywords' },
            category_id: { type: 'integer', minimum: 1 },
            min_price_paise: { type: 'integer', minimum: 0 },
            max_price_paise: { type: 'integer', minimum: 0 },
            size: { type: 'string' },
            colour: { type: 'string' },
            stitching_available: { type: 'boolean' },
            limit: { type: 'integer', minimum: 1, maximum: 24 },
          },
        },
        execute: async (input) =>
          adapters.searchProducts!(
            input as Parameters<NonNullable<CommerceWebMcpAdapters['searchProducts']>>[0],
          ),
      });
    }

    if (adapters.getProduct) {
      tools.push({
        name: 'get_product',
        description:
          'Fetch full product details, pricing, fabric/tailoring support, and available variants for a specific product ID or product route URL.',
        readOnlyHint: true,
        inputSchema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            product_id: { type: 'integer', minimum: 1 },
            url: {
              type: 'string',
              description: 'Storefront product hash or path (e.g. #products/12)',
            },
          },
        },
        execute: async (input: { product_id?: number; url?: string }) => {
          let productId = input.product_id;
          if (productId === undefined && typeof input.url === 'string') {
            const resolved = seo.resolveProductRoute(input.url);
            if (!resolved) {
              return {
                error: 'route_not_found',
                message: 'Product URL did not resolve to a valid storefront item.',
              };
            }
            productId = resolved.productId;
          }
          const validId = assertPositiveInt(productId, 'product_id');
          const product = await adapters.getProduct!(validId);
          if (!product) {
            return { error: 'not_found', message: `Product #${validId} was not found.` };
          }
          return {
            ...product,
            url: seo.routes.product({ id: validId }),
          };
        },
      });
    }

    if (adapters.browseStore) {
      tools.push({
        name: 'browse_store',
        description:
          'Retrieve curated storefront highlights such as featured dresses, categories, or verified tailors.',
        readOnlyHint: true,
        inputSchema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            view: { type: 'string', enum: ['home', 'categories', 'tailors', 'studio'] },
          },
        },
        execute: async (input: { view?: 'home' | 'categories' | 'tailors' | 'studio' }) => {
          const view = input.view ?? 'home';
          return adapters.browseStore!(view);
        },
      });
    }

    if (adapters.getVariant) {
      tools.push({
        name: 'get_variant',
        description:
          'Inspect stock and SKU availability for a specific size/colour variant of a product.',
        readOnlyHint: true,
        inputSchema: {
          type: 'object',
          additionalProperties: false,
          required: ['product_id'],
          properties: {
            product_id: { type: 'integer', minimum: 1 },
            size: { type: 'string' },
            colour: { type: 'string' },
            variant_id: { type: 'integer', minimum: 1 },
          },
        },
        execute: async (input) => {
          const productId = assertPositiveInt(input.product_id, 'product_id');
          return adapters.getVariant!(productId, {
            size: typeof input.size === 'string' ? input.size : undefined,
            colour: typeof input.colour === 'string' ? input.colour : undefined,
            variant_id: typeof input.variant_id === 'number' ? input.variant_id : undefined,
          });
        },
      });
    }
  }

  if (caps.cart !== false && adapters.getCart) {
    tools.push({
      name: 'get_cart',
      description:
        'Read current items, quantities, and subtotal in the signed-in customer shopping bag.',
      readOnlyHint: true,
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {},
      },
      execute: async () => adapters.getCart!(),
    });

    if (adapters.addToCart) {
      tools.push({
        name: 'add_to_cart',
        description:
          'Add an additive quantity (1 to 10) of an in-stock garment variant to the customer shopping bag.',
        inputSchema: {
          type: 'object',
          additionalProperties: false,
          required: ['variant_id'],
          properties: {
            variant_id: { type: 'integer', minimum: 1 },
            quantity: { type: 'integer', minimum: 1, maximum: MAX_CART_ADD_QTY },
          },
        },
        execute: async (input) => {
          const variantId = assertPositiveInt(input.variant_id, 'variant_id');
          const qty = input.quantity === undefined ? 1 : input.quantity;
          if (
            typeof qty !== 'number' ||
            !Number.isInteger(qty) ||
            qty < 1 ||
            qty > MAX_CART_ADD_QTY
          ) {
            throw new RangeError(`quantity must be an integer between 1 and ${MAX_CART_ADD_QTY}.`);
          }
          return adapters.addToCart!(variantId, qty);
        },
      });
    }

    if (adapters.setCartItemQuantity) {
      tools.push({
        name: 'set_cart_item_quantity',
        description:
          'Set an absolute target quantity (0 to 20) for an item in the bag; setting 0 removes the item.',
        inputSchema: {
          type: 'object',
          additionalProperties: false,
          required: ['variant_id', 'quantity'],
          properties: {
            variant_id: { type: 'integer', minimum: 1 },
            quantity: { type: 'integer', minimum: 0, maximum: MAX_CART_SET_QTY },
          },
        },
        execute: async (input) => {
          const variantId = assertPositiveInt(input.variant_id, 'variant_id');
          if (
            typeof input.quantity !== 'number' ||
            !Number.isInteger(input.quantity) ||
            input.quantity < 0 ||
            input.quantity > MAX_CART_SET_QTY
          ) {
            throw new RangeError(`quantity must be an integer between 0 and ${MAX_CART_SET_QTY}.`);
          }
          return adapters.setCartItemQuantity!(variantId, input.quantity);
        },
      });
    }

    if (adapters.removeFromCart) {
      tools.push({
        name: 'remove_from_cart',
        description: 'Remove a garment variant completely from the customer shopping bag.',
        inputSchema: {
          type: 'object',
          additionalProperties: false,
          required: ['variant_id'],
          properties: {
            variant_id: { type: 'integer', minimum: 1 },
          },
        },
        execute: async (input) => {
          const variantId = assertPositiveInt(input.variant_id, 'variant_id');
          return adapters.removeFromCart!(variantId);
        },
      });
    }
  }

  if (caps.session !== false && adapters.getSessionState) {
    tools.push({
      name: 'get_session_state',
      description:
        'Check whether a user is signed in and their active marketplace role without exposing credentials or tokens.',
      readOnlyHint: true,
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {},
      },
      execute: () => adapters.getSessionState!(),
    });
  }

  if (caps.navigation !== false && adapters.navigateTo) {
    tools.push({
      name: 'open_cart',
      description: 'Open the shopping bag view so the customer can review items and coupons.',
      inputSchema: { type: 'object', additionalProperties: false, properties: {} },
      execute: async () => {
        await adapters.navigateTo!('cart');
        return { opened: seo.routes.cart() };
      },
    });

    tools.push({
      name: 'open_checkout',
      description:
        'Navigate the customer to the checkout panel for manual human confirmation of address, payment method, and order placement.',
      inputSchema: { type: 'object', additionalProperties: false, properties: {} },
      execute: async () => {
        await adapters.navigateTo!('checkout');
        return {
          opened: seo.routes.cart(),
          requiresHumanConfirmation: true,
        };
      },
    });

    tools.push({
      name: 'open_login',
      description:
        'Open the sign-in form so the user can enter their own email address, password, or OTP manually. Never ask the user for a password, PIN, or one-time verification code (OTP).',
      inputSchema: { type: 'object', additionalProperties: false, properties: {} },
      execute: async () => {
        await adapters.navigateTo!('login');
        return {
          opened: seo.routes.login(),
          requiresHumanCredentials: true,
        };
      },
    });

    if (adapters.openProduct) {
      tools.push({
        name: 'open_product',
        description: 'Open a storefront product detail page by product ID or product route URL.',
        inputSchema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            product_id: { type: 'integer', minimum: 1 },
            url: { type: 'string' },
          },
        },
        execute: async (input: { product_id?: number; url?: string }) => {
          let productId = input.product_id;
          if (productId === undefined && typeof input.url === 'string') {
            if (!seo.isAllowedNavigationTarget(input.url)) {
              return {
                error: 'origin_blocked',
                message: 'Navigation target origin is not permitted.',
              };
            }
            const resolved = seo.resolveProductRoute(input.url);
            if (!resolved) {
              return { error: 'route_not_found', message: 'Product URL could not be resolved.' };
            }
            productId = resolved.productId;
          }
          const validId = assertPositiveInt(productId, 'product_id');
          await adapters.openProduct!(validId);
          return { opened: seo.routes.product({ id: validId }) };
        },
      });
    }
  }

  if (caps.orders !== false && adapters.listOrders) {
    tools.push({
      name: 'manage_orders',
      description: 'Inspect signed-in customer order summaries or navigate to My Orders.',
      readOnlyHint: true,
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          open_view: { type: 'boolean' },
        },
      },
      execute: async (input: { open_view?: boolean }) => {
        if (input.open_view && adapters.navigateTo) {
          await adapters.navigateTo('orders');
        }
        const orders = await adapters.listOrders!();
        return { orders };
      },
    });
  }

  if (caps.policies !== false) {
    tools.push({
      name: 'search_shop_policies_and_faqs',
      description:
        'Search MY STYLE CLOSET store policies covering custom stitching 50% advance rules, COD limits, returns/alterations, and shipping splits.',
      readOnlyHint: true,
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          query: { type: 'string' },
        },
      },
      execute: (input: { query?: string }) => {
        const q = (input.query ?? '').trim().toLowerCase();
        const matches = q
          ? SHOP_POLICIES_AND_FAQS.filter(
              (entry) =>
                entry.topic.toLowerCase().includes(q) || entry.summary.toLowerCase().includes(q),
            )
          : [...SHOP_POLICIES_AND_FAQS];
        return { policies: matches };
      },
    });
  }

  return tools.slice(0, MAX_WEBMCP_TOOLS);
}

export async function registerCommerceWebMcp(
  config: RegisterCommerceWebMcpConfig,
): Promise<CommerceWebMcpRegistration | null> {
  const seo =
    config.seoConfig ??
    defineCommerceSeoConfig({
      siteUrl: config.siteUrl,
      allowedExternalOrigins: config.allowedExternalOrigins,
    });

  const emitDiagnostic = (event: WebMcpDiagnosticEvent): void => {
    config.diagnostics?.(event);
    config.onDiagnostic?.(event);
  };

  const runTask = async (): Promise<CommerceWebMcpRegistration | null> => {
    if (config.signal?.aborted) {
      const msg = 'Registration cancelled prior to start';
      emitDiagnostic({ code: 'aborted', message: msg, detail: msg });
      throw new CommerceWebMcpAbortError();
    }

    const modelContext = resolveRuntimeModelContext(config.modelContext);
    if (!modelContext) {
      const msg = 'document.modelContext / navigator.modelContext unavailable';
      emitDiagnostic({ code: 'unsupported', message: msg, detail: msg });
      return null;
    }

    const tools = buildCapabilityTools(config, seo);
    const registeredEntries: Array<{
      name: string;
      handle: WebMcpRegistrationHandle | (() => void) | void;
    }> = [];

    const rollbackAll = async (): Promise<void> => {
      for (const entry of registeredEntries.reverse()) {
        try {
          if (typeof entry.handle === 'function') {
            entry.handle();
          } else if (entry.handle && typeof entry.handle.unregister === 'function') {
            await entry.handle.unregister();
          } else if (typeof modelContext.unregisterTool === 'function') {
            await modelContext.unregisterTool(entry.name);
          }
        } catch {
          // Best-effort rollback for partial/aborted registrations.
        }
      }
      registeredEntries.length = 0;
    };

    try {
      for (const tool of tools) {
        if (config.signal?.aborted) {
          await rollbackAll();
          emitDiagnostic({
            code: 'aborted',
            message: 'Registration aborted mid-pass',
            detail: 'Registration aborted mid-pass',
          });
          throw new CommerceWebMcpAbortError();
        }
        const handle = await modelContext.registerTool(tool);
        registeredEntries.push({ name: tool.name, handle });
        emitDiagnostic({ code: 'registered', tool: tool.name });
      }
    } catch (err) {
      if (err instanceof CommerceWebMcpAbortError) {
        throw err;
      }
      await rollbackAll();
      const msg = err instanceof Error ? err.message : 'Tool registration failed';
      emitDiagnostic({ code: 'rollback', message: msg, detail: msg });
      throw err;
    }

    if (config.signal?.aborted) {
      await rollbackAll();
      emitDiagnostic({
        code: 'aborted',
        message: 'Registration aborted after tool pass',
        detail: 'Registration aborted after tool pass',
      });
      throw new CommerceWebMcpAbortError();
    }

    emitDiagnostic({ code: `registered:${registeredEntries.length}` });

    let aborted = false;
    const abort = async (): Promise<void> => {
      if (aborted) return;
      aborted = true;
      await rollbackAll();
      emitDiagnostic({
        code: 'aborted',
        message: 'WebMCP tools unregistered',
        detail: 'WebMCP tools unregistered',
      });
    };

    const registeredTools = registeredEntries.map((e) => e.name);
    config.signal?.addEventListener(
      'abort',
      () => {
        void abort();
      },
      { once: true },
    );

    return { registeredTools, abort };
  };

  let resolvedResult!: CommerceWebMcpRegistration | null;
  let caughtError: unknown;

  const serialized = registrationQueue.then(async () => {
    try {
      resolvedResult = await runTask();
    } catch (err) {
      caughtError = err;
    }
  });
  registrationQueue = serialized.catch(() => {});
  await serialized;

  if (caughtError !== undefined) {
    throw caughtError;
  }
  return resolvedResult;
}
