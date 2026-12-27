import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'outline' | 'soft' | 'danger' | 'light';
export type ButtonSize = 'sm' | 'md';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-wine text-white hover:bg-deep',
  outline: 'bg-transparent text-wine border border-wine hover:bg-cream',
  soft: 'bg-sage-light text-deep hover:bg-[#dce1d1]',
  danger: 'bg-danger text-white hover:bg-[#7d2e38]',
  light: 'bg-cream text-wine hover:bg-white',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'px-3 py-2 text-[10px] tracking-[0.6px] min-h-[34px]',
  md: 'px-5 py-3 text-[11px] tracking-[0.6px] min-h-[40px]',
};

export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  type = 'button',
  className = '',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={[
        'inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[3px] font-semibold transition duration-300 ease-[var(--msc-ease-out)] hover:-translate-y-[1px] active:translate-y-0 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wine disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:translate-y-0 disabled:active:scale-100',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        fullWidth ? 'w-full' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {children}
    </button>
  );
}
