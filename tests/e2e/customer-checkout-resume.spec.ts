import { expect, test } from "@playwright/test";
import { saveCheckoutForSignIn, takeCheckoutAfterSignIn } from "@/lib/customer-checkout-resume";

test("sign-in cart storage excludes identity and pricing, is scoped, expiring and single-use", () => {
  const values = new Map<string, string>();
  const location = { pathname: "/order", search: "?qr=one" };
  const original = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: {
    location,
    sessionStorage: {
      setItem: (key: string, value: string) => values.set(key, value),
      getItem: (key: string) => values.get(key) ?? null,
      removeItem: (key: string) => values.delete(key),
    },
  } });
  try {
    const selections = [{ drinkId: "burger", quantity: 2, notes: "No onions", modifierSelections: [
      { groupId: "sauce", modifierId: "bbq", quantity: 1, priceDelta: "0.50" },
    ], unitPrice: "6.00", customerEmail: "private@example.com" }];
    saveCheckoutForSignIn(selections);
    const stored = [...values.values()][0];
    expect(stored).not.toContain("private@example.com");
    expect(stored).not.toContain("unitPrice");
    expect(stored).not.toContain("priceDelta");
    location.search = "?qr=two";
    expect(takeCheckoutAfterSignIn()).toBeNull();
    location.search = "?qr=one";
    expect(takeCheckoutAfterSignIn()).toEqual([{ drinkId: "burger", quantity: 2, notes: "No onions", modifierSelections: [
      { groupId: "sauce", modifierId: "bbq", quantity: 1 },
    ] }]);
    expect(takeCheckoutAfterSignIn()).toBeNull();
    saveCheckoutForSignIn(selections);
    const key = [...values.keys()][0];
    values.set(key, JSON.stringify({ ...JSON.parse(values.get(key)!), expiresAt: 0 }));
    expect(takeCheckoutAfterSignIn()).toBeNull();
    values.set(key, "not json");
    expect(takeCheckoutAfterSignIn()).toBeNull();
    values.set(key, JSON.stringify({ expiresAt: Date.now() + 60000, items: [{ drinkId: "burger", quantity: -1 }] }));
    expect(takeCheckoutAfterSignIn()).toBeNull();
  } finally {
    if (original) Object.defineProperty(globalThis, "window", original);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
