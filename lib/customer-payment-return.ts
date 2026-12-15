import type { LocalCustomerOrder } from "@/lib/constants";

export type CustomerPaymentReview = {
  order: LocalCustomerOrder;
  state: "OPEN" | "PAID" | "CONFIRMING" | "CLOSED";
  checkoutUrl: string | null;
  confirmationHref: string | null;
};

const storageKey = (orderId: string) => `foodie-payment-return:${orderId}`;

export function saveCustomerPaymentReturn(orderId: string, customerToken: string) {
  try {
    window.sessionStorage.setItem(storageKey(orderId), JSON.stringify({
      customerToken,
      expiresAt: Date.now() + 24 * 60 * 60 * 1000,
      handoff: true,
    }));
  } catch {
    // Local order history can still authorize a manually resumed guest payment.
  }
}

export function readCustomerPaymentReturn(orderId: string, consumeHandoff = false) {
  try {
    const key = storageKey(orderId);
    const value = JSON.parse(window.sessionStorage.getItem(key) ?? "null");
    if (!value || typeof value.customerToken !== "string" ||
      typeof value.expiresAt !== "number" || value.expiresAt <= Date.now()) {
      window.sessionStorage.removeItem(key);
      return null;
    }
    if (consumeHandoff) {
      window.sessionStorage.setItem(key, JSON.stringify({ ...value, handoff: false }));
    }
    return { customerToken: value.customerToken as string, handoff: value.handoff === true };
  } catch {
    return null;
  }
}
