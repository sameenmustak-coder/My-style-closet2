# AI Data Design — My Style Closet

## 1. Product Mock Data Schema (`AiProductDto`)
- `id`: number
- `name`: string
- `category`: string
- `description`: string
- `price_paise`: number
- `sizes`: string[]
- `colours`: string[]
- `occasion`: 'wedding' | 'party' | 'daily_wear'
- `image_url`: string
- `seller_id`: number
- `in_stock`: boolean
- `popularity_score`: number

## 2. Customer Preference Profile (`CustomerPreferenceDto`)
- `customer_id`: number
- `interests`: string[]
- `browsing_history`: number[] (product IDs)
- `wishlist_products`: number[]
- `cart_products`: number[]
- `previous_purchases`: number[]
- `preferred_budget_paise`: number
- `preferred_sizes`: string[]
- `preferred_colours`: string[]
- `preferred_occasions`: string[]
