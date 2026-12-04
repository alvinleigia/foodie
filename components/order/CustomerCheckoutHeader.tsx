"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

export function CustomerCheckoutHeader({ fixed, children }: { fixed: boolean; children: ReactNode }) {
  const placeholderRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const placeholder = placeholderRef.current;
    const header = headerRef.current;
    if (!fixed || !placeholder || !header) return;

    function measure() {
      if (!placeholder || !header) return;
      const documentTop = placeholder.getBoundingClientRect().top + window.scrollY;
      placeholder.style.height = `${Math.max(0, header.getBoundingClientRect().bottom - documentTop)}px`;
    }

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      placeholder.style.height = "";
    };
  }, [fixed]);

  return (
    <div ref={placeholderRef} className={fixed ? "mb-4" : undefined}>
      <div
        ref={headerRef}
        data-slot="customer-order-header"
        className={fixed ? "fixed inset-x-0 top-0 z-40 border-b border-teal-100 bg-white px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-4" : undefined}
      >
        <div className={fixed ? "mx-auto max-w-6xl" : undefined}>{children}</div>
      </div>
    </div>
  );
}
