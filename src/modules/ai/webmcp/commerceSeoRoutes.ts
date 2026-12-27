export interface CommerceProductRouteRef {
  id: number;
  title?: string;
  slug?: string;
}

export interface CommerceSeoRoutesConfig {
  siteUrl: string;
  allowedExternalOrigins?: readonly string[];
}

export interface ResolvedProductRoute {
  kind: 'product';
  productId: number;
}

export interface ValidatedCommerceSeoConfig {
  readonly siteOrigin: string;
  readonly allowedExternalOrigins: ReadonlySet<string>;
  readonly routes: {
    readonly home: () => string;
    readonly catalog: () => string;
    readonly categories: () => string;
    readonly tailors: () => string;
    readonly studio: () => string;
    readonly cart: () => string;
    readonly orders: () => string;
    readonly login: () => string;
    readonly product: (ref: CommerceProductRouteRef, options?: { absolute?: boolean }) => string;
  };
  resolveProductRoute: (rawUrlOrHash: string) => ResolvedProductRoute | null;
  isAllowedNavigationTarget: (rawUrlOrHash: string, currentOrigin?: string) => boolean;
}

function normalizeSiteOrigin(rawSiteUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawSiteUrl);
  } catch {
    throw new RangeError(
      `Invalid commerce siteUrl "${rawSiteUrl}": expected an http or https origin.`,
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new RangeError(
      `Invalid commerce siteUrl "${rawSiteUrl}": protocol must be http: or https:.`,
    );
  }
  if (parsed.username || parsed.password) {
    throw new RangeError(
      `Invalid commerce siteUrl "${rawSiteUrl}": embedded credentials are not allowed.`,
    );
  }
  if (parsed.search || parsed.hash) {
    throw new RangeError(
      `Invalid commerce siteUrl "${rawSiteUrl}": query strings and fragments are not allowed in siteUrl.`,
    );
  }
  if (parsed.pathname !== '/' && parsed.pathname !== '') {
    throw new RangeError(
      `Invalid commerce siteUrl "${rawSiteUrl}": sub-paths are not allowed; use the root origin.`,
    );
  }

  return parsed.origin;
}

export function defineCommerceSeoConfig(
  config: CommerceSeoRoutesConfig,
): ValidatedCommerceSeoConfig {
  const siteOrigin = normalizeSiteOrigin(config.siteUrl);
  const allowedExternalOrigins = new Set<string>();

  for (const origin of config.allowedExternalOrigins ?? []) {
    allowedExternalOrigins.add(normalizeSiteOrigin(origin));
  }

  return {
    siteOrigin,
    allowedExternalOrigins,
    routes: {
      home: () => '#home',
      catalog: () => '#products',
      categories: () => '#categories',
      tailors: () => '#tailors',
      studio: () => '#studio',
      cart: () => '#cart',
      orders: () => '#account/orders',
      login: () => '#account/login',
      product: (ref, options) => {
        if (!Number.isInteger(ref.id) || ref.id <= 0) {
          throw new RangeError('Product route ID must be a positive integer.');
        }
        const hash = `#products/${ref.id}`;
        return options?.absolute ? `${siteOrigin}/${hash}` : hash;
      },
    },
    resolveProductRoute: (rawUrlOrHash: string): ResolvedProductRoute | null => {
      const trimmed = rawUrlOrHash.trim();
      if (!trimmed) {
        return null;
      }

      let candidateHash = trimmed;
      if (/^https?:\/\//i.test(trimmed)) {
        try {
          const parsed = new URL(trimmed);
          if (parsed.origin !== siteOrigin && !allowedExternalOrigins.has(parsed.origin)) {
            return null;
          }
          candidateHash = parsed.hash || parsed.pathname;
        } catch {
          return null;
        }
      }

      const hashMatch = /^#products\/(\d+)$/.exec(candidateHash);
      if (hashMatch) {
        const productId = Number(hashMatch[1]);
        return Number.isInteger(productId) && productId > 0 ? { kind: 'product', productId } : null;
      }

      const pathMatch = /^\/?products\/(\d+)$/.exec(candidateHash);
      if (pathMatch) {
        const productId = Number(pathMatch[1]);
        return Number.isInteger(productId) && productId > 0 ? { kind: 'product', productId } : null;
      }

      return null;
    },
    isAllowedNavigationTarget: (rawUrlOrHash: string, currentOrigin?: string): boolean => {
      const trimmed = rawUrlOrHash.trim();
      if (!trimmed) {
        return false;
      }
      if (trimmed.startsWith('#')) {
        return trimmed.length > 1 && !/\s/.test(trimmed);
      }
      if (trimmed.startsWith('/')) {
        return !trimmed.startsWith('//') && !/\s/.test(trimmed);
      }
      try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          return false;
        }
        if (currentOrigin && parsed.origin === currentOrigin) {
          return true;
        }
        return parsed.origin === siteOrigin || allowedExternalOrigins.has(parsed.origin);
      } catch {
        return false;
      }
    },
  };
}
