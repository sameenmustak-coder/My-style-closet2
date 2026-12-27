import { useState } from 'react';
import { Container } from '../../../shared/ui/index.ts';
import type { HomeCategoryTile } from '../schema/home.schema.ts';

export interface CategoryTilesProps {
  categories: HomeCategoryTile[];
  selectedCategoryId: number | null;
  onSelectCategory: (categoryId: number | null) => void;
  heading?: string;
  eyebrow?: string;
  subtitle?: string;
}

function CategoryTileCard({
  category,
  selected,
  onSelect,
}: {
  category: HomeCategoryTile;
  selected: boolean;
  onSelect: () => void;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const showImage = Boolean(category.image_url) && !imageFailed;

  return (
    <a
      href="#featured"
      data-category-id={category.id}
      aria-current={selected ? 'true' : undefined}
      onClick={(e) => {
        e.preventDefault();
        onSelect();
      }}
      className={[
        'group relative block h-[205px] min-w-0 overflow-hidden rounded-[5px] bg-sage-light shadow-[var(--shadow-card)] transition duration-500 ease-[var(--msc-ease-out)] hover:-translate-y-0.5 hover:shadow-[var(--shadow-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wine md:h-[250px]',
        selected ? 'ring-2 ring-wine' : '',
        'last:col-span-2 last:h-[170px] md:last:col-span-1 md:last:h-[250px]',
      ].join(' ')}
    >
      {showImage ? (
        <img
          src={category.image_url!}
          alt={`${category.name} collection`}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          onError={() => setImageFailed(true)}
          className="h-full w-full object-cover object-top transition duration-700 ease-[var(--msc-ease-out)] group-hover:scale-[1.06]"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-deep to-wine px-4 text-center">
          <span className="font-display text-lg font-semibold text-white">{category.name}</span>
        </div>
      )}

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 top-[40%] bg-gradient-to-b from-transparent to-[#251619b8]"
      />
      <div className="pointer-events-none absolute bottom-[17px] left-[15px] right-[15px] z-[1] flex items-baseline justify-between gap-2">
        <span className="truncate font-display text-[18px] font-semibold text-white">
          {category.name} →
        </span>
      </div>
    </a>
  );
}

export function CategoryTiles({
  categories,
  selectedCategoryId,
  onSelectCategory,
  heading = 'Shop by Category',
  eyebrow = 'Find your look',
  subtitle = 'Beautifully curated styles for every side of you.',
}: CategoryTilesProps) {
  return (
    <section
      id="categories"
      aria-labelledby="categories-heading"
      className="scroll-mt-24 py-[45px] md:py-[65px]"
    >
      <Container>
        <div className="mb-[30px] text-center">
          <p className="msc-eyebrow">{eyebrow}</p>
          <h2
            id="categories-heading"
            className="my-[7px] font-display text-[29px] font-semibold text-wine md:text-[34px]"
          >
            {heading}
          </h2>
          <p className="text-[11px] text-muted">{subtitle}</p>
          {selectedCategoryId !== null ? (
            <button
              type="button"
              onClick={() => onSelectCategory(null)}
              className="mt-2 text-xs font-semibold text-wine underline-offset-4 hover:underline"
            >
              Show all categories
            </button>
          ) : null}
        </div>

        {categories.length > 0 ? (
          <div
            data-testid="category-tiles-grid"
            className="msc-stagger grid grid-cols-2 gap-[10px] md:grid-cols-3 md:gap-[15px] lg:grid-cols-5"
          >
            {categories.map((category) => (
              <CategoryTileCard
                key={category.id}
                category={category}
                selected={selectedCategoryId === category.id}
                onSelect={() =>
                  onSelectCategory(selectedCategoryId === category.id ? null : category.id)
                }
              />
            ))}
          </div>
        ) : (
          <div className="rounded-[5px] border border-line bg-surface px-6 py-8 text-center text-sm text-muted">
            Collections will appear here once shops begin listing designs.
          </div>
        )}
      </Container>
    </section>
  );
}
