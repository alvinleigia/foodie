import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { canAccessCustomerPayment, getCustomerPaymentState } from "@/lib/customer-payment-policy";
import { getCustomerPaymentReturnHref } from "@/lib/customer-navigation";
import { readCustomerPaymentReturn, saveCustomerPaymentReturn } from "@/lib/customer-payment-return";

const order = {
  id: "order-one", source: "CUSTOMER_SELF_SERVICE", checkoutMode: "GUEST",
  customerToken: "secret", customerId: null as string | null,
  status: "PENDING", paymentStatus: "PENDING", paymentAmount: "12.50",
  paymentCurrency: "GBP", stripeCheckoutSessionId: "cs_original",
};
const session = {
  id: "cs_original", client_reference_id: "order-one", metadata: { orderId: "order-one" },
  amount_total: 1250, currency: "gbp", status: "open", payment_status: "unpaid",
  expires_at: Math.floor(Date.now() / 1000) + 3600, url: "https://checkout.stripe.com/original",
};

test("payment access requires the guest token or the actual account owner, never staff access", () => {
  expect(canAccessCustomerPayment(order, "secret", null)).toBe(true);
  expect(canAccessCustomerPayment(order, undefined, "customer-one")).toBe(false);
  expect(canAccessCustomerPayment(order, "wrong", null)).toBe(false);
  const account = { ...order, checkoutMode: "ACCOUNT", customerId: "customer-one" };
  expect(canAccessCustomerPayment(account, "secret", null)).toBe(false);
  expect(canAccessCustomerPayment(account, "secret", "customer-two")).toBe(false);
  expect(canAccessCustomerPayment(account, undefined, "customer-one")).toBe(true);
  expect(canAccessCustomerPayment({ ...order, source: "STAFF_CREATED" }, "secret", null)).toBe(false);
});

test("only a matching open unpaid original session can continue payment", () => {
  expect(getCustomerPaymentState(order, session)).toBe("OPEN");
  for (const changed of [
    { id: "cs_other" }, { client_reference_id: "other" }, { metadata: { orderId: "other" } },
    { amount_total: 1251 }, { currency: "usd" },
  ]) expect(() => getCustomerPaymentState(order, { ...session, ...changed })).toThrow("does not match");
  expect(getCustomerPaymentState({ ...order, paymentStatus: "PAID" }, null)).toBe("PAID");
  expect(getCustomerPaymentState(order, { ...session, status: "complete" })).toBe("CONFIRMING");
  expect(getCustomerPaymentState(order, { ...session, payment_status: "paid" })).toBe("CONFIRMING");
  expect(getCustomerPaymentState(order, { ...session, status: "expired" })).toBe("CLOSED");
  expect(getCustomerPaymentState(order, { ...session, expires_at: 1 })).toBe("CLOSED");
  expect(getCustomerPaymentState(order, { ...session, url: null })).toBe("CLOSED");
  expect(getCustomerPaymentState({ ...order, status: "CANCELLED" }, session)).toBe("CLOSED");
  for (const paymentStatus of ["CANCELLED", "FAILED", "REFUNDED", "REFUND_PENDING"]) {
    expect(getCustomerPaymentState({ ...order, paymentStatus }, session)).toBe("CLOSED");
  }
});

test("payment handoff is single-use but its credential survives Back and refresh, with an expiry", () => {
  const values = new Map<string, string>();
  const original = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: { sessionStorage: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  } } });
  try {
    saveCustomerPaymentReturn("one", "secret");
    expect(readCustomerPaymentReturn("two", true)).toBeNull();
    expect(readCustomerPaymentReturn("one", true)).toEqual({ customerToken: "secret", handoff: true });
    expect(readCustomerPaymentReturn("one", true)).toEqual({ customerToken: "secret", handoff: false });
    const [key, value] = [...values.entries()][0];
    values.set(key, JSON.stringify({ ...JSON.parse(value), expiresAt: 0 }));
    expect(readCustomerPaymentReturn("one")).toBeNull();
    values.set(key, "invalid json");
    expect(readCustomerPaymentReturn("one")).toBeNull();
    Object.defineProperty(globalThis, "window", { configurable: true, value: { get sessionStorage() { throw new Error("blocked"); } } });
    expect(() => saveCustomerPaymentReturn("one", "secret")).not.toThrow();
    expect(readCustomerPaymentReturn("one", true)).toBeNull();
  } finally {
    if (original) Object.defineProperty(globalThis, "window", original);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("both checkout return links preserve the public restaurant context without credentials", () => {
  expect(getCustomerPaymentReturnHref("one", { orderingPointQrSlug: "table one" })).toBe("/order/payment/return?order_id=one&qr=table+one");
  expect(getCustomerPaymentReturnHref("one", { routeSlug: "restaurant" })).toBe("/order/payment/return?order_id=one&route=restaurant");
});

test("checkout recovery scopes and authorizes before Stripe and never creates sessions or orders", () => {
  const api = readFileSync("app/api/orders/[id]/checkout/route.ts", "utf8");
  expect(api).toContain("eq(orders.organizationId, context.organizationId)");
  expect(api).toContain("order.orderingPointId !== context.orderingPointId");
  expect(api).toContain('session?.user.kind === "customer" ? session.user.id : null');
  expect(api.indexOf("canAccessCustomerPayment(order")).toBeLessThan(api.indexOf("checkout.sessions.retrieve"));
  expect(api).toContain("order.stripeConnectedAccountId");
  expect(api).not.toMatch(/sessions\.create|\.insert\(|\.update\(/);
  const create = readFileSync("app/api/orders/route.ts", "utf8");
  expect(create).toContain("const cancelPath = getCustomerPaymentReturnHref(");
  expect(create).not.toContain('"/order/status?payment=cancelled"');
});
