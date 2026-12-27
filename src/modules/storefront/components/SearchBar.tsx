import { Search, X } from 'lucide-react';
import type { FormEvent } from 'react';
import { Button } from '../../../shared/ui/index.ts';

export interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (query: string) => void;
  onClear?: () => void;
  placeholder?: string;
  id?: string;
  className?: string;
  tone?: 'surface' | 'hero';
}

export function SearchBar({
  value,
  onChange,
  onSubmit,
  onClear,
  placeholder = 'Search sarees, kurtis, lehengas, or shops',
  id = 'home-search-input',
  className = '',
  tone = 'surface',
}: SearchBarProps) {
  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit(value.trim());
  };

  const containerTone =
    tone === 'hero'
      ? 'border-white/30 bg-surface text-ink shadow-[var(--shadow-hover)]'
      : 'border-line bg-surface text-ink shadow-[var(--shadow-card)]';

  return (
    <form
      role="search"
      aria-label="Search marketplace catalogue"
      onSubmit={handleFormSubmit}
      className={[
        'flex w-full min-w-0 items-center gap-2 rounded-[10px] border p-1.5',
        containerTone,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <label htmlFor={id} className="sr-only">
        Search designs, categories, or shops
      </label>
      <span className="pl-2 text-muted" aria-hidden="true">
        <Search size={18} />
      </span>
      <input
        id={id}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="min-w-0 flex-1 rounded-[6px] bg-transparent px-1 py-2 text-sm text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-wine"
      />
      {value.length > 0 && onClear ? (
        <button
          type="button"
          onClick={onClear}
          aria-label="Clear search"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-muted hover:bg-cream hover:text-wine focus-visible:outline-2 focus-visible:outline-wine"
        >
          <X size={16} aria-hidden="true" />
        </button>
      ) : null}
      <Button type="submit" size="sm">
        Search
      </Button>
    </form>
  );
}
