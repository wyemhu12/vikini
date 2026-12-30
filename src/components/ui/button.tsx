import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils/cn";

const buttonVariants = cva(
  "relative touch-target-44 inline-flex items-center justify-center whitespace-nowrap rounded-(--radius) text-sm font-medium cursor-pointer transition-[background-color,color,border-color,scale,filter] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 motion-reduce:transition-[background-color,color,border-color,filter] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:ring-offset-2 focus-visible:ring-offset-(--surface) disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        // Primary call-to-action: solid accent that follows the active theme.
        default:
          "bg-(--accent) text-(--on-accent) hover:brightness-110 active:brightness-95 shadow-sm",
        destructive: "bg-(--danger) text-(--danger-foreground) hover:bg-(--danger-hover) shadow-sm",
        outline: "border border-(--line) bg-transparent text-(--text) hover:bg-(--raised)",
        secondary: "bg-(--raised) text-(--text) border border-(--line) hover:bg-(--raised-hover)",
        ghost: "text-(--text) hover:bg-(--raised)",
        link: "text-(--accent) underline-offset-4 hover:underline",
        // Vikini specific variants
        glass:
          "bg-(--raised) hover:bg-(--raised-hover) border border-(--line) text-(--text) shadow-sm backdrop-blur-md",
        island:
          "bg-(--raised) hover:bg-(--raised-hover) text-(--text) backdrop-blur-xl border border-(--line) shadow-(--shadow-elevated)",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-[calc(var(--radius)-2px)] px-3",
        lg: "h-11 rounded-[var(--radius)] px-8",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      asChild = false,
      loading = false,
      disabled,
      onClick,
      tabIndex,
      children,
      ...props
    },
    ref
  ) => {
    const isDisabled = Boolean(disabled || loading);

    if (asChild) {
      // Radix Slot mergeProps invokes child.props.onClick BEFORE Slot's onClick and lets childProps.tabIndex
      // win over slotProps.tabIndex; clear child onClick and force tabIndex=-1 while disabled/loading.
      const slotChild =
        isDisabled && React.isValidElement<{ onClick?: unknown; tabIndex?: number }>(children)
          ? React.cloneElement(children, { onClick: undefined, tabIndex: -1 })
          : children;

      return (
        <Slot
          {...props}
          ref={ref}
          className={cn(
            buttonVariants({ variant, size, className }),
            isDisabled && "pointer-events-none opacity-50"
          )}
          aria-busy={loading ? true : props["aria-busy"]}
          aria-disabled={isDisabled ? true : props["aria-disabled"]}
          data-loading={loading ? "" : undefined}
          tabIndex={isDisabled ? -1 : tabIndex}
          onClick={
            isDisabled
              ? (e: React.MouseEvent<HTMLButtonElement>) => {
                  e.preventDefault();
                  e.stopPropagation();
                }
              : onClick
          }
        >
          {slotChild}
        </Slot>
      );
    }

    return (
      <button
        {...props}
        ref={ref}
        className={cn(buttonVariants({ variant, size, className }))}
        disabled={isDisabled}
        aria-busy={loading ? true : props["aria-busy"]}
        data-loading={loading ? "" : undefined}
        tabIndex={tabIndex}
        onClick={onClick}
      >
        {loading ? (
          <>
            <span className="inline-flex items-center justify-center gap-[inherit] opacity-0 select-none">
              {children}
            </span>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center"
            >
              <Loader2
                aria-hidden="true"
                className="h-4 w-4 animate-spin motion-reduce:animate-none"
              />
            </span>
          </>
        ) : (
          children
        )}
      </button>
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
