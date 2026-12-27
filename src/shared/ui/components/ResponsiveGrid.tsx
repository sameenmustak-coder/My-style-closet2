import type { ReactNode } from 'react';

export interface ContainerProps {
  children: ReactNode;
  className?: string;
}

export function Container({ children, className = '' }: ContainerProps) {
  return (
    <div
      className={['mx-auto w-[calc(100%-24px)] max-w-[1180px] sm:w-[92%]', className]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </div>
  );
}

export interface ResponsiveGridProps {
  columns?: 2 | 3 | 4;
  children: ReactNode;
  className?: string;
  testId?: string;
}

const COLUMN_CLASSES: Record<2 | 3 | 4, string> = {
  2: 'grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-[18px]',
  3: 'grid-cols-1 min-[391px]:grid-cols-2 md:grid-cols-3 gap-3 md:gap-[18px]',
  4: 'grid-cols-1 min-[391px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-[18px]',
};

export function ResponsiveGrid({
  columns = 4,
  children,
  className = '',
  testId,
}: ResponsiveGridProps) {
  return (
    <div
      data-testid={testId}
      className={['grid min-w-0', COLUMN_CLASSES[columns], className].filter(Boolean).join(' ')}
    >
      {children}
    </div>
  );
}
