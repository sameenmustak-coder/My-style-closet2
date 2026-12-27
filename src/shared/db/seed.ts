import {
  PRICING_SETTING_KEYS,
  DEFAULT_PRICING_SETTINGS,
} from '../../modules/pricing/schema/pricing.schema.ts';
import { seedStorefrontIfEmpty } from '../../modules/storefront/service/seed.ts';
import type { RepositoryRegistry } from '../repository/interfaces.ts';

const DEFAULT_SETTINGS: Array<{ key: string; value: string }> = [
  { key: 'default_commission_percent', value: '10' },
  {
    key: PRICING_SETTING_KEYS.gstThresholdPaise,
    value: String(DEFAULT_PRICING_SETTINGS.gst_threshold_paise),
  },
  {
    key: PRICING_SETTING_KEYS.gstLowPercent,
    value: String(DEFAULT_PRICING_SETTINGS.gst_low_percent),
  },
  {
    key: PRICING_SETTING_KEYS.gstHighPercent,
    value: String(DEFAULT_PRICING_SETTINGS.gst_high_percent),
  },
  {
    key: PRICING_SETTING_KEYS.deliveryFeePaise,
    value: String(DEFAULT_PRICING_SETTINGS.delivery_fee_paise),
  },
  {
    key: PRICING_SETTING_KEYS.deliveryFreeAbovePaise,
    value: String(DEFAULT_PRICING_SETTINGS.delivery_free_above_paise),
  },
  {
    key: PRICING_SETTING_KEYS.codLimitPaise,
    value: String(DEFAULT_PRICING_SETTINGS.cod_limit_paise),
  },
];

/**
 * Idempotent seed helper for database initialization.
 * Populates baseline platform settings (only missing keys) and storefront showcase items when empty.
 */
export async function seedDatabase(repos: RepositoryRegistry): Promise<void> {
  for (const entry of DEFAULT_SETTINGS) {
    const existing = await repos.settings.findByKey(entry.key);
    if (!existing) {
      await repos.settings.create(entry);
    }
  }

  await seedStorefrontIfEmpty(repos);
}
