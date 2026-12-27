export interface AiProductDto {
  id: number;
  name: string;
  category: string;
  description: string;
  price_paise: number;
  sizes: string[];
  colours: string[];
  occasion: 'wedding' | 'party' | 'daily_wear';
  image_url: string;
  seller_id: number;
  in_stock: boolean;
  popularity_score: number;
}

export interface CustomerPreferenceDto {
  customer_id: number;
  interests: string[];
  browsing_history: number[]; // product ids
  wishlist_products: number[];
  cart_products: number[];
  previous_purchases: number[];
  preferred_budget_paise: number;
  preferred_sizes: string[];
  preferred_colours: string[];
  preferred_occasions: string[];
}

export const MOCK_AI_PRODUCTS: AiProductDto[] = [
  {
    id: 1,
    name: 'Royal Zari Silk Saree',
    category: 'Sarees',
    description:
      'Exquisite handwoven silk saree with intricate gold zari weaving for weddings and festivities.',
    price_paise: 350000,
    sizes: ['Free Size'],
    colours: ['Maroon', 'Gold'],
    occasion: 'wedding',
    image_url:
      'https://images.unsplash.com/photo-1610030469983-98e550d6193c?auto=format&fit=crop&q=80&w=800',
    seller_id: 101,
    in_stock: true,
    popularity_score: 95,
  },
  {
    id: 2,
    name: 'Designer Anarkali Kurti Set',
    category: 'Kurtis & Suits',
    description:
      'Flowing georgette Anarkali suit paired with embroidered dupatta for festive gatherings.',
    price_paise: 180000,
    sizes: ['S', 'M', 'L', 'XL'],
    colours: ['Sage Green', 'Ivory'],
    occasion: 'party',
    image_url:
      'https://images.unsplash.com/photo-1583391733956-3750e0ff4e8b?auto=format&fit=crop&q=80&w=800',
    seller_id: 102,
    in_stock: true,
    popularity_score: 88,
  },
  {
    id: 3,
    name: 'Casual Cotton Handblock Kurti',
    category: 'Kurtis',
    description: 'Breathable cotton daily wear kurti featuring traditional block prints.',
    price_paise: 89000,
    sizes: ['XS', 'S', 'M', 'L', 'XL'],
    colours: ['Indigo', 'White'],
    occasion: 'daily_wear',
    image_url:
      'https://images.unsplash.com/photo-1608256246200-53e635b5b65f?auto=format&fit=crop&q=80&w=800',
    seller_id: 101,
    in_stock: true,
    popularity_score: 82,
  },
  {
    id: 4,
    name: 'Bridal Lehanga Choli',
    category: 'Lehengas',
    description: 'Heavy embroidered bridal lehanga in rich velvet with sparkling stone work.',
    price_paise: 850000,
    sizes: ['S', 'M', 'L'],
    colours: ['Crimson Red', 'Gold'],
    occasion: 'wedding',
    image_url:
      'https://images.unsplash.com/photo-1617627143750-d86bc21e42bb?auto=format&fit=crop&q=80&w=800',
    seller_id: 103,
    in_stock: true,
    popularity_score: 98,
  },
  {
    id: 5,
    name: 'Party Wear Cocktail Gown',
    category: 'Gowns',
    description: 'Sleek floor-length gown with metallic sheen and graceful flare.',
    price_paise: 299000,
    sizes: ['S', 'M', 'L'],
    colours: ['Midnight Blue', 'Silver'],
    occasion: 'party',
    image_url:
      'https://images.unsplash.com/photo-1566174053879-31528523f8ae?auto=format&fit=crop&q=80&w=800',
    seller_id: 102,
    in_stock: true,
    popularity_score: 90,
  },
];

export const MOCK_CUSTOMER_PREFERENCE: CustomerPreferenceDto = {
  customer_id: 1,
  interests: ['Silk Sarees', 'Handblock Kurtis', 'Bridal Wear'],
  browsing_history: [1, 3],
  wishlist_products: [1],
  cart_products: [2],
  previous_purchases: [3],
  preferred_budget_paise: 400000,
  preferred_sizes: ['M', 'L', 'Free Size'],
  preferred_colours: ['Maroon', 'Sage Green', 'Indigo'],
  preferred_occasions: ['wedding', 'party'],
};
