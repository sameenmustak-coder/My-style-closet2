import { AiService } from './aiService.ts';
import { RecommendationService } from './recommendationService.ts';

export interface ChatMessage {
  sender: 'user' | 'bot';
  text: string;
  timestamp: string;
}

export class ChatbotService {
  private aiService: AiService;
  private recommendationService: RecommendationService;

  constructor(aiService?: AiService, recommendationService?: RecommendationService) {
    this.aiService = aiService ?? new AiService();
    this.recommendationService = recommendationService ?? new RecommendationService();
  }

  async handleQuery(userQuery: string): Promise<string> {
    const lower = userQuery.toLowerCase();
    if (lower.includes('wedding') || lower.includes('saree')) {
      const trending = this.recommendationService.getTrendingProducts(1);
      return `For weddings, our trending ${trending[0]?.name ?? 'Zari Silk Saree'} is a stunning choice!`;
    }
    if (lower.includes('budget') || lower.includes('cheap') || lower.includes('affordable')) {
      const filtered = this.recommendationService.filterProducts({ maxBudgetPaise: 100000 });
      return `We have lovely budget-friendly styles starting under ₹1,000 like our ${filtered[0]?.name ?? 'Cotton Kurti'}.`;
    }

    const aiRes = await this.aiService.generateTextCompletion({ prompt: userQuery });
    return aiRes;
  }
}
