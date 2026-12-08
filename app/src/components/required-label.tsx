import { cn } from '@/lib/utils';

/**
 * Field label with the conventional red asterisk. Display-only — the real
 * gates are form validation on submit. Use for any required field label
 * across admin forms.
 */
export function RequiredLabel({
  children,
  htmlFor,
  className,
}: {
  children: React.ReactNode;
  htmlFor?: string;
  className?: string;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className={cn(
        'flex items-center gap-2 text-sm leading-none font-medium select-none',
        className
      )}
    >
      {children}
      <span aria-hidden="true" className="text-destructive">
        *
      </span>
    </label>
  );
}
