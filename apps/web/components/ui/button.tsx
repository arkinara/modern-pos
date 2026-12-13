import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-control text-sm font-medium transition-all duration-150 ease-out active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        primary:
          'bg-accent text-on-accent shadow-[var(--pos-shadow-xs)] hover:bg-accent-hover hover:shadow-[var(--pos-shadow-sm)]',
        destructive:
          'bg-danger text-on-danger shadow-[var(--pos-shadow-xs)] hover:opacity-90 hover:shadow-[var(--pos-shadow-sm)]',
        subtle: 'bg-surface-muted text-text hover:bg-border/60',
        outline:
          'border border-border bg-surface text-text shadow-[var(--pos-shadow-xs)] hover:border-control hover:bg-surface-muted/60',
        ghost: 'text-muted hover:bg-surface-muted hover:text-text',
      },
      size: {
        default: 'h-11 px-4',
        sm: 'h-9 px-3 text-[0.8125rem]',
        icon: 'size-11',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : 'button';
  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

export { buttonVariants };
