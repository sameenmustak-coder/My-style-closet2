# AI Workflow — My Style Closet

## 1. Recommendation Pipeline
1. **Data Ingestion:** Collects customer activity (browsing history, wishlist, cart, past purchases, budget, preferred occasion and size).
2. **Rule-Based Filter:** Applies hard filters (stock availability, size match, budget range, occasion).
3. **Scoring & Ranking:** Calculates similarity and popularity score.
4. **AI Personalisation (Future/Mock):** Ranks top items using user embedding similarity.
5. **Presentation:** Returns sorted product recommendations to storefront components.

## 2. Chatbot & Assistant Workflow
1. Customer inputs text or voice query.
2. `chatbotService` parses intent (recommend dress, find tailor, check order status).
3. `aiService` or rule matcher generates contextual response and product suggestions.
