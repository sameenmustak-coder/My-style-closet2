import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AccountApiClient } from '../../account/services/accountApi.ts';
import type { StoredSession } from '../../account/services/sessionStore.ts';
import {
  MAX_PRODUCT_IMAGE_BYTES,
  ProductImageUploader,
  resolveImageMime,
  validateSelectedImageFile,
} from '../components/ProductImageUploader.tsx';
import { SellerWorkspace } from '../components/SellerWorkspace.tsx';

const noop = () => undefined;

const SELLER_SESSION: StoredSession = {
  accessToken: 'seller-token',
  refreshToken: 'seller-refresh',
  expiresAtMs: Date.now() + 3_600_000,
  user: {
    id: 1,
    role: 'seller',
    name: 'Meera Studio',
    email: 'meera@example.com',
    phone: null,
    status: 'active',
    created_at: '2026-12-27T00:00:00.000Z',
    updated_at: '2026-12-27T00:00:00.000Z',
  },
};

describe('Seller product image uploader UI & validation', () => {
  it('validates allowed image formats (JPG/JPEG/PNG/WEBP), empty files, and 5 MB limit', () => {
    expect(resolveImageMime({ name: 'dress.JPG', type: '' })).toBe('image/jpeg');
    expect(resolveImageMime({ name: 'dress.jpeg', type: 'image/jpg' })).toBe('image/jpeg');
    expect(resolveImageMime({ name: 'dress.png', type: 'image/png' })).toBe('image/png');
    expect(resolveImageMime({ name: 'dress.webp', type: 'image/webp' })).toBe('image/webp');

    expect(
      validateSelectedImageFile({ name: 'kurti.jpg', type: 'image/jpeg', size: 120_000 }),
    ).toBeNull();
    expect(
      validateSelectedImageFile({ name: 'kurti.png', type: 'image/png', size: 250_000 }),
    ).toBeNull();
    expect(
      validateSelectedImageFile({ name: 'kurti.webp', type: 'image/webp', size: 300_000 }),
    ).toBeNull();

    expect(validateSelectedImageFile({ name: 'doc.pdf', type: 'application/pdf', size: 1000 })).toMatch(
      /not a supported format/i,
    );
    expect(validateSelectedImageFile({ name: 'anim.gif', type: 'image/gif', size: 1000 })).toMatch(
      /not a supported format/i,
    );
    expect(validateSelectedImageFile({ name: 'empty.png', type: 'image/png', size: 0 })).toMatch(
      /empty/i,
    );
    expect(
      validateSelectedImageFile({
        name: 'huge.jpg',
        type: 'image/jpeg',
        size: MAX_PRODUCT_IMAGE_BYTES + 1,
      }),
    ).toMatch(/5 MB limit/i);
  });

  it('renders Upload Product Images dropzone, Browse Images button, previews, Primary badge, Replace, Set primary, Delete, and progress bar', () => {
    const html = renderToStaticMarkup(
      <ProductImageUploader
        idPrefix="test-prod"
        existingImages={[
          {
            id: 10,
            product_id: 1,
            url: '/api/v1/media/11111111-2222-4333-8444-555555555555.jpg',
            position: 1,
            created_at: '2026-12-27T00:00:00.000Z',
            updated_at: '2026-12-27T00:00:00.000Z',
          },
          {
            id: 11,
            product_id: 1,
            url: '/api/v1/media/22222222-2222-4333-8444-555555555555.png',
            position: 2,
            created_at: '2026-12-27T00:00:00.000Z',
            updated_at: '2026-12-27T00:00:00.000Z',
          },
        ]}
        uploadProgress={65}
        uploadLabel="Uploading image 2 of 2..."
        onAddFiles={noop}
        onSetPrimaryExisting={noop}
        onReplaceExisting={noop}
        onRemoveExisting={noop}
      />,
    );

    expect(html).toContain('Upload Product Images');
    expect(html).toContain('Browse Images');
    expect(html).toContain('Drag and drop product images here');
    expect(html).toContain('2 / 8 images');
    expect(html).toContain('Primary');
    expect(html).toContain('Set primary');
    expect(html).toContain('Replace');
    expect(html).toContain('Delete product image 1');
    expect(html).toContain('Uploading image 2 of 2...');
    expect(html).toContain('65%');
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('/api/v1/media/11111111-2222-4333-8444-555555555555.jpg');
  });

  it('renders Upload Product Images section and Listing status selector inside SellerWorkspace upload tab', () => {
    const api = new AccountApiClient();
    const html = renderToStaticMarkup(
      <SellerWorkspace
        api={api}
        session={SELLER_SESSION}
        navItems={[{ id: 'seller-upload', label: 'Upload Products', href: '#seller/upload' }]}
        section="upload"
        onNavigate={noop}
        onLogout={noop}
      />,
    );

    expect(html).toContain('Add a new product listing');
    expect(html).toContain('Upload Product Images');
    expect(html).toContain('Browse Images');
    expect(html).toContain('Listing status');
    expect(html).toContain('Active (visible in storefront)');
  });
});
