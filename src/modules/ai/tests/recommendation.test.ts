import { describe, expect, it } from 'vitest';
import { MOCK_AI_PRODUCTS, MOCK_CUSTOMER_PREFERENCE } from '../schema/ai.types.ts';
import { AiService } from '../service/aiService.ts';
import { ChatbotService } from '../service/chatbotService.ts';
import { RecommendationService } from '../service/recommendationService.ts';

describe('Stage AI-1: AI Recommendation Foundation', () => {
  it('AI-REC-01: validates mock product data and attributes', () => {
    expect(MOCK_AI_PRODUCTS.length).toBeGreaterThan(0);
    for (const p of MOCK_AI_PRODUCTS) {
      expect(p.id).toBeTypeOf('number');
      expect(p.name).toBeTypeOf('string');
      expect(p.price_paise).toBeGreaterThan(0);
      expect(p.sizes.length).toBeGreaterThan(0);
      expect(p.colours.length).toBeGreaterThan(0);
      expect(['wedding', 'party', 'daily_wear']).toContain(p.occasion);
    }
  });

  it('AI-REC-02: validates customer preference data structure', () => {
    expect(MOCK_CUSTOMER_PREFERENCE.customer_id).toBe(1);
    expect(MOCK_CUSTOMER_PREFERENCE.interests.length).toBeGreaterThan(0);
    expect(MOCK_CUSTOMER_PREFERENCE.preferred_budget_paise).toBeGreaterThan(0);
  });

  it('AI-REC-03: recommendationService returns similar, trending, and personalized products', () => {
    const recService = new RecommendationService(MOCK_AI_PRODUCTS);

    const similar = recService.getSimilarProducts(1, 2);
    expect(similar.length).toBeGreaterThan(0);

    const trending = recService.getTrendingProducts(2);
    expect(trending.length).toBe(2);
    expect(trending[0].popularity_score).toBeGreaterThanOrEqual(trending[1].popularity_score);

    const personalized = recService.getPersonalizedRecommendations(MOCK_CUSTOMER_PREFERENCE, 3);
    expect(personalized.length).toBeGreaterThan(0);

    const filtered = recService.filterProducts({ occasion: 'wedding', maxBudgetPaise: 500000 });
    expect(filtered.length).toBeGreaterThan(0);
    for (const f of filtered) {
      expect(f.occasion).toBe('wedding');
      expect(f.price_paise).toBeLessThanOrEqual(500000);
    }
  });

  it('AI-REC-04: aiService and chatbotService initialize and respond correctly', async () => {
    const aiService = new AiService();
    expect(aiService.isConfigured()).toBe(false);

    const chatbot = new ChatbotService(aiService);
    const reply1 = await chatbot.handleQuery('Show me wedding dresses');
    expect(reply1.toLowerCase()).toContain('wedding');

    const reply2 = await chatbot.handleQuery('Looking for budget outfits under 1000');
    expect(reply2.toLowerCase()).toContain('budget');
  });
});
