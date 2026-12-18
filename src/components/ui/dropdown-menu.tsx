"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

type PendingFocusTarget = "first" | "last" | null;

interface DropdownMenuContextValue {
  open: boolean;
  setOpen: (open: boolean, options?: { restoreFocus?: boolean }) => void;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  pendingFocusRef: React.MutableRefObject<PendingFocusTarget>;
}

const DropdownMenuContext = React.createContext<DropdownMenuContextValue | null>(null);

function useDropdownMenuContext(): DropdownMenuContextValue {
  const ctx = React.useContext(DropdownMenuContext);
  if (!ctx) {
    throw new Error("DropdownMenu components must be used within <DropdownMenu>");
  }
  return ctx;
}

function getEnabledMenuItems(menu: HTMLElement | null): HTMLElement[] {
  if (!menu) {
    return [];
  }
  return Array.from(
    menu.querySelectorAll<HTMLElement>(
      '[role="menuitem"]:not([disabled]):not([aria-disabled="true"])',
    ),
  );
}

export interface DropdownMenuProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
}

export function DropdownMenu({ open, onOpenChange, children }: DropdownMenuProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const pendingFocusRef = React.useRef<PendingFocusTarget>(null);
  const isControlled = open !== undefined;
  const currentOpen = isControlled ? open : uncontrolledOpen;

  const setOpen = React.useCallback(
    (next: boolean, options?: { restoreFocus?: boolean }) => {
      if (!isControlled) {
        setUncontrolledOpen(next);
      }
      onOpenChange?.(next);
      if (!next && options?.restoreFocus && triggerRef.current?.isConnected) {
        triggerRef.current.focus();
      }
    },
    [isControlled, onOpenChange],
  );

  React.useEffect(() => {
    if (!currentOpen) {
      return;
    }

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false, { restoreFocus: true });
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [currentOpen, setOpen]);

  return (
    <DropdownMenuContext.Provider
      value={{ open: currentOpen, setOpen, triggerRef, pendingFocusRef }}
    >
      <div ref={containerRef} className="relative inline-block min-w-0 max-w-full text-left">
        {children}
      </div>
    </DropdownMenuContext.Provider>
  );
}

export function DropdownMenuTrigger({
  className,
  onClick,
  onKeyDown,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const { open, setOpen, triggerRef, pendingFocusRef } = useDropdownMenuContext();
  return (
    <button
      ref={triggerRef}
      type="button"
      aria-haspopup="menu"
      aria-expanded={open}
      className={cn("cursor-pointer", className)}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) {
          pendingFocusRef.current = null;
          setOpen(!open);
        }
      }}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (event.defaultPrevented) {
          return;
        }
        if (event.key === "ArrowDown") {
          event.preventDefault();
          pendingFocusRef.current = "first";
          setOpen(true);
        } else if (event.key === "ArrowUp") {
          event.preventDefault();
          pendingFocusRef.current = "last";
          setOpen(true);
        }
      }}
      {...props}
    >
      {children}
    </button>
  );
}

export interface DropdownMenuContentProps extends React.HTMLAttributes<HTMLDivElement> {
  align?: "start" | "end";
}

export function DropdownMenuContent({
  align = "end",
  className,
  onKeyDown,
  children,
  ...props
}: DropdownMenuContentProps) {
  const { open, setOpen, pendingFocusRef } = useDropdownMenuContext();
  const menuRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open || !pendingFocusRef.current) {
      return;
    }
    const items = getEnabledMenuItems(menuRef.current);
    const target =
      pendingFocusRef.current === "last" ? items[items.length - 1] : items[0];
    pendingFocusRef.current = null;
    target?.focus();
  }, [open, pendingFocusRef]);

  if (!open) {
    return null;
  }

  const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented) {
      return;
    }

    const items = getEnabledMenuItems(menuRef.current);
    if (items.length === 0) {
      return;
    }

    const activeIndex = items.findIndex((item) => item === document.activeElement);

    switch (event.key) {
      case "ArrowDown": {
        event.preventDefault();
        const nextIndex = activeIndex < 0 ? 0 : (activeIndex + 1) % items.length;
        items[nextIndex]?.focus();
        break;
      }
      case "ArrowUp": {
        event.preventDefault();
        const prevIndex =
          activeIndex < 0 ? items.length - 1 : (activeIndex - 1 + items.length) % items.length;
        items[prevIndex]?.focus();
        break;
      }
      case "Home": {
        event.preventDefault();
        items[0]?.focus();
        break;
      }
      case "End": {
        event.preventDefault();
        items[items.length - 1]?.focus();
        break;
      }
      case "Escape": {
        event.preventDefault();
        setOpen(false, { restoreFocus: true });
        break;
      }
      default:
        break;
    }
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      onKeyDown={handleMenuKeyDown}
      className={cn(
        "vn-panel-in absolute z-40 mt-1.5 min-w-[220px] rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-1.5 shadow-[0_0_0_1px_rgba(9,9,11,0.03),0_16px_40px_-12px_rgba(9,9,11,0.22)]",
        align === "end" ? "right-0" : "left-0",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function DropdownMenuLabel({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("px-2.5 py-1.5 text-xs font-medium text-[var(--text-muted)]", className)}
      {...props}
    />
  );
}

export function DropdownMenuSeparator({
  className,
  ...props
}: React.HTMLAttributes<HTMLHRElement>) {
  return (
    <hr
      aria-hidden="true"
      className={cn("my-1 border-0 border-t border-[var(--border-default)]", className)}
      {...props}
    />
  );
}

export interface DropdownMenuItemProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  inset?: boolean;
  /**
   * Render the child element (e.g. Next.js `<Link>`) directly with `role="menuitem"`
   * instead of nesting an anchor inside a `<button>` (invalid HTML).
   */
  asChild?: boolean;
}

const MENU_ITEM_BASE_CLASS =
  "flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-subtle)] focus-visible:bg-[var(--bg-subtle)] disabled:pointer-events-none disabled:opacity-50";

export function DropdownMenuItem({
  className,
  inset,
  asChild = false,
  onClick,
  children,
  ...props
}: DropdownMenuItemProps) {
  const { setOpen } = useDropdownMenuContext();
  const mergedClassName = cn(MENU_ITEM_BASE_CLASS, inset && "pl-8", className);

  if (
    asChild &&
    React.isValidElement<{
      className?: string;
      role?: string;
      tabIndex?: number;
      onClick?: React.MouseEventHandler<HTMLElement>;
    }>(children)
  ) {
    const childOnClick = children.props.onClick;
    return React.cloneElement(children, {
      role: "menuitem",
      tabIndex: children.props.tabIndex ?? -1,
      className: cn(mergedClassName, children.props.className),
      onClick: (event: React.MouseEvent<HTMLElement>) => {
        childOnClick?.(event);
        onClick?.(event as unknown as React.MouseEvent<HTMLButtonElement>);
        if (!event.defaultPrevented) {
          setOpen(false);
        }
      },
    });
  }

  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      className={mergedClassName}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) {
          setOpen(false, { restoreFocus: true });
        }
      }}
      {...props}
    >
      {children}
    </button>
  );
}
