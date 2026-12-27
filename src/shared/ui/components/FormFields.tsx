import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';

const CONTROL_BASE =
  'w-full min-w-0 max-w-full rounded-[3px] border border-line bg-surface px-3 py-2.5 text-xs text-ink placeholder:text-muted focus:border-sage focus-visible:border-wine focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-wine disabled:opacity-50';

export interface FormFieldProps {
  label: string;
  htmlFor: string;
  required?: boolean;
  error?: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}

export function FormField({
  label,
  htmlFor,
  required = false,
  error,
  hint,
  className = '',
  children,
}: FormFieldProps) {
  return (
    <div className={['flex min-w-0 flex-1 flex-col gap-1.5', className].filter(Boolean).join(' ')}>
      <label htmlFor={htmlFor} className="text-[11px] font-semibold text-ink">
        {label}
        {required ? <span aria-hidden="true"> *</span> : null}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export function TextInput({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={[CONTROL_BASE, className].filter(Boolean).join(' ')} {...props} />;
}

export function SelectInput({
  className = '',
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={[CONTROL_BASE, className].filter(Boolean).join(' ')} {...props}>
      {children}
    </select>
  );
}

export function TextArea({
  className = '',
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={[CONTROL_BASE, 'min-h-[85px] resize-y', className].filter(Boolean).join(' ')}
      {...props}
    />
  );
}
