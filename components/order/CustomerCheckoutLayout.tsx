"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

import { cn } from "@/lib/utils";

export function CustomerCheckoutLayout({
  children,
  backAction,
  primaryAction,
  centered = false,
  enabled = true,
}: {
  children: ReactNode;
  backAction?: ReactNode;
  primaryAction?: ReactNode;
  centered?: boolean;
  enabled?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const actions = actionsRef.current;
    if (!enabled || !container || !actions) return;

    function measure() {
      if (!container || !actions) return;
      container.style.setProperty("--checkout-top", `${Math.max(0, container.getBoundingClientRect().top + window.scrollY)}px`);
      container.style.setProperty("--checkout-actions-height", `${actions.getBoundingClientRect().height}px`);
    }

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(actions);
    if (container.parentElement) observer.observe(container.parentElement);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [enabled, centered]);

  if (!enabled) return children;

  return (
    <div ref={containerRef} data-slot="customer-checkout-layout" className="pb-[calc(var(--checkout-actions-height,5rem)+1rem)]">
      <div
        data-slot="customer-checkout-content"
        className={centered ? "flex min-h-[max(0px,calc(100dvh-var(--checkout-top,0px)-var(--checkout-actions-height,5rem)))] flex-col justify-center py-6" : undefined}
      >
        {children}
      </div>
      <div
        ref={actionsRef}
        data-slot="customer-checkout-actions"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-teal-100 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(15,118,110,0.06)]"
      >
        <div className={cn(
          "mx-auto grid gap-3",
          centered ? "max-w-xl" : "max-w-6xl",
          primaryAction ? "grid-cols-[auto_minmax(0,1fr)] max-[359px]:grid-cols-1 sm:grid-cols-2" : "grid-cols-1",
        )}>
          {backAction}
          {primaryAction}
        </div>
      </div>
    </div>
  );
}
