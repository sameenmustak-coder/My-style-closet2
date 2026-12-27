import crypto from 'node:crypto';
import type { RepositoryRegistry } from '../../../shared/repository/interfaces.ts';

/**
 * Seeds initial Gokak storefront records strictly when the in-memory store is empty.
 * Called only from server.ts so unit/API tests using createApp() always start clean.
 */
export async function seedStorefrontIfEmpty(repos: RepositoryRegistry): Promise<void> {
  const existingCount = await repos.products.count();
  if (existingCount > 0) {
    return;
  }

  const randomSecretHash = () => crypto.randomBytes(32).toString('hex');

  const sellerUser = await repos.users.create({
    role: 'seller',
    name: 'Meera Kulkarni',
    email: 'meera.kulkarni@mystylecloset.in',
    phone: null,
    password_hash: randomSecretHash(),
    status: 'active',
  });

  const reviewer = await repos.users.create({
    role: 'customer',
    name: 'Ananya Rao',
    email: 'ananya.rao@mystylecloset.in',
    phone: null,
    password_hash: randomSecretHash(),
    status: 'active',
  });

  const seller = await repos.sellers.create({
    user_id: sellerUser.id,
    legal_name: 'Meera Thread Studio',
    gstin: null,
    pan: null,
    status: 'approved',
    commission_percent: 10,
  });

  const shopMeera = await repos.shops.create({
    seller_id: seller.id,
    name: 'Meera Thread Studio',
    city: 'Gokak',
    address: 'MG Road, Gokak',
    logo_url: null,
    active: true,
  });

  const shopLoom = await repos.shops.create({
    seller_id: seller.id,
    name: 'Gokak Loom House',
    city: 'Gokak',
    address: 'Bazaar Street, Gokak',
    logo_url: null,
    active: true,
  });

  const catAnarkali = await repos.categories.create({
    parent_id: null,
    name: 'Anarkali Suits',
    slug: 'anarkali-suits',
  });
  const catLehengas = await repos.categories.create({
    parent_id: null,
    name: 'Lehengas',
    slug: 'lehengas',
  });
  const catKurtis = await repos.categories.create({
    parent_id: null,
    name: 'Kurtis',
    slug: 'kurtis',
  });
  const catBlouses = await repos.categories.create({
    parent_id: null,
    name: 'Designer Blouses',
    slug: 'designer-blouses',
  });

  const seedProducts = [
    {
      shop_id: shopMeera.id,
      category_id: catAnarkali.id,
      title: 'Ivory Garden Anarkali',
      description: 'Flowing cotton-silk Anarkali with delicate tonal floral embroidery.',
      price_paise: 249_000,
      mrp_paise: 299_000,
      gst_percent: 5,
      stitching_available: true,
      image: '/src/assets/images/product_ivory_anarkali_1798021844844.jpg',
      colour: 'Ivory',
      rating: 5,
      comment: 'Soft fabric and lovely drape for festive evenings.',
    },
    {
      shop_id: shopMeera.id,
      category_id: catLehengas.id,
      title: 'Rosewood Festive Lehenga',
      description:
        'Deep burgundy georgette lehenga with hand-finished border and matching dupatta.',
      price_paise: 429_000,
      mrp_paise: 499_000,
      gst_percent: 18,
      stitching_available: true,
      image: '/src/assets/images/product_rosewood_lehenga_1798021846325.jpg',
      colour: 'Burgundy',
      rating: 5,
      comment: 'Rich wine tone and careful finishing.',
    },
    {
      shop_id: shopLoom.id,
      category_id: catKurtis.id,
      title: 'Sage Bloom Kurti',
      description: 'Everyday elegance in breathable muted sage cotton with minimal threadwork.',
      price_paise: 119_000,
      mrp_paise: 149_000,
      gst_percent: 5,
      stitching_available: false,
      image: '/src/assets/images/product_sage_kurti_1798021844420.jpg',
      colour: 'Sage',
      rating: 4,
      comment: 'Comfortable fit for daily wear.',
    },
    {
      shop_id: shopMeera.id,
      category_id: catBlouses.id,
      title: 'Marigold Designer Blouse',
      description: 'Structured raw silk saree blouse finished with subtle handcrafted embroidery.',
      price_paise: 159_000,
      mrp_paise: 199_000,
      gst_percent: 5,
      stitching_available: true,
      image: '/src/assets/images/product_marigold_blouse_1798021852920.jpg',
      colour: 'Marigold',
      rating: 5,
      comment: 'Pairs beautifully with ivory and silk sarees.',
    },
  ];

  for (let idx = 0; idx < seedProducts.length; idx += 1) {
    const item = seedProducts[idx];
    const product = await repos.products.create({
      shop_id: item.shop_id,
      category_id: item.category_id,
      title: item.title,
      description: item.description,
      price_paise: item.price_paise,
      mrp_paise: item.mrp_paise,
      gst_percent: item.gst_percent,
      stitching_available: item.stitching_available,
      status: 'active',
    });

    await repos.product_images.create({
      product_id: product.id,
      url: item.image,
      position: 0,
    });
    await repos.product_images.create({
      product_id: product.id,
      url: '/src/assets/images/hero_festive_editorial_1798021845747.jpg',
      position: 1,
    });

    const variantSpecs = [
      { size: 'S', colour: item.colour, stock: 4 },
      { size: 'M', colour: item.colour, stock: 10 },
      { size: 'L', colour: item.colour, stock: 2 },
      { size: 'XL', colour: item.colour, stock: 0 },
    ];
    for (const v of variantSpecs) {
      await repos.product_variants.create({
        product_id: product.id,
        size: v.size,
        colour: v.colour,
        sku: `MSC-SEED-${idx + 1}-${v.size}`,
        stock: v.stock,
      });
    }

    await repos.reviews.create({
      product_id: product.id,
      user_id: reviewer.id,
      rating: item.rating,
      comment: item.comment,
    });
  }

  await repos.banners.create({
    title: 'Festive Season Edit — Up to 20% off curated boutique wear',
    image_url: '/src/assets/images/hero_festive_editorial_1798021845747.jpg',
    target_url: '#featured',
    is_paid: false,
    active: true,
  });

  await repos.banners.create({
    title: 'Custom Stitching Studio — Made-to-measure fits from local tailors',
    image_url: '/src/assets/images/product_rosewood_lehenga_1798021846325.jpg',
    target_url: '#studio',
    is_paid: true,
    active: true,
  });

  if ((await repos.tailors.count()) === 0) {
    const tailorUserOne = await repos.users.create({
      role: 'tailor',
      name: 'Savita Patwardhan',
      email: 'savita.patwardhan@mystylecloset.in',
      phone: null,
      password_hash: randomSecretHash(),
      status: 'active',
    });
    const tailorOne = await repos.tailors.create({
      user_id: tailorUserOne.id,
      status: 'approved',
      turnaround_days: 5,
      service_area: 'Gokak — MG Road & Bazaar Street',
      rating_avg: 4.9,
    });
    await repos.tailor_services.create({
      tailor_id: tailorOne.id,
      garment_type: 'Designer Blouse',
      base_price_paise: 65_000,
    });
    await repos.tailor_services.create({
      tailor_id: tailorOne.id,
      garment_type: 'Anarkali Suit',
      base_price_paise: 120_000,
    });

    const tailorUserTwo = await repos.users.create({
      role: 'tailor',
      name: 'Rukmini Desai Atelier',
      email: 'rukmini.desai@mystylecloset.in',
      phone: null,
      password_hash: randomSecretHash(),
      status: 'active',
    });
    const tailorTwo = await repos.tailors.create({
      user_id: tailorUserTwo.id,
      status: 'approved',
      turnaround_days: 7,
      service_area: 'Gokak — Vidyanagar & Belagavi Road',
      rating_avg: 4.8,
    });
    await repos.tailor_services.create({
      tailor_id: tailorTwo.id,
      garment_type: 'Lehenga Choli',
      base_price_paise: 185_000,
    });
    await repos.tailor_services.create({
      tailor_id: tailorTwo.id,
      garment_type: 'Kurti Set',
      base_price_paise: 75_000,
    });
  }
}
