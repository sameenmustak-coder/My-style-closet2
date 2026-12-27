import {
  AiProductDto,
  CustomerPreferenceDto,
  MOCK_AI_PRODUCTS,
  MOCK_CUSTOMER_PREFERENCE,
} from '../schema/ai.types.ts';

export class RecommendationService {
  private products: AiProductDto[];

  constructor(products: AiProductDto[] = MOCK_AI_PRODUCTS) {
    this.products = products;
  }

  getSimilarProducts(productId: number, limit = 3): AiProductDto[] {
    const target = this.products.find((p) => p.id === productId);
    if (!target) {
      return this.products.slice(0, limit);
    }
    return this.products
      .filter(
        (p) =>
          p.id !== target.id && (p.category === target.category || p.occasion === target.occasion),
      )
      .slice(0, limit);
  }

  getTrendingProducts(limit = 4): AiProductDto[] {
    return [...this.products]
      .sort((a, b) => b.popularity_score - a.popularity_score)
      .slice(0, limit);
  }

  getPersonalizedRecommendations(
    preference: CustomerPreferenceDto = MOCK_CUSTOMER_PREFERENCE,
    limit = 4,
  ): AiProductDto[] {
    // Rule-based hybrid filter + preference scoring
    const scored = this.products.map((product) => {
      let score = product.popularity_score;
      if (preference.preferred_occasions.includes(product.occasion)) {
        score += 30;
      }
      if (product.price_paise <= preference.preferred_budget_paise) {
        score += 20;
      }
      if (preference.preferred_colours.some((c) => product.colours.includes(c))) {
        score += 25;
      }
      if (
        preference.interests.some((interest) =>
          product.category.toLowerCase().includes(interest.toLowerCase()),
        )
      ) {
        score += 40;
      }
      return { product, score };
    });

    return scored
      .sort((a, b) => b.score - a.score)
      .map((item) => item.product)
      .slice(0, limit);
  }

  filterProducts(filters: {
    occasion?: 'wedding' | 'party' | 'daily_wear';
    maxBudgetPaise?: number;
    size?: string;
    colour?: string;
  }): AiProductDto[] {
    return this.products.filter((p) => {
      if (filters.occasion && p.occasion !== filters.occasion) return false;
      if (filters.maxBudgetPaise && p.price_paise > filters.maxBudgetPaise) return false;
      if (filters.size && !p.sizes.includes(filters.size) && !p.sizes.includes('Free Size'))
        return false;
      if (filters.colour && !p.colours.includes(filters.colour)) return false;
      return true;
    });
  }
}
