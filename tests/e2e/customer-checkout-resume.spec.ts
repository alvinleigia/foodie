import { expect, test } from "@playwright/test";
import { clearCustomerCart, clearStaffCart, readCustomerCart, readStaffCart, saveCustomerCart, saveStaffCart, saveCheckoutForSignIn, takeCheckoutAfterSignIn } from "@/lib/customer-checkout-resume";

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

test("reload cart is reusable, scoped, expiring and excludes cached pricing or identity", () => {
  const values = new Map<string, string>();
  const original = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: {
    sessionStorage: {
      setItem: (key: string, value: string) => values.set(key, value),
      getItem: (key: string) => values.get(key) ?? null,
      removeItem: (key: string) => values.delete(key),
    },
  } });
  try {
    const items = [{ drinkId: "burger", quantity: 2, notes: "No onions", modifierSelections: [
      { groupId: "sauce", modifierId: "bbq", quantity: 1, priceDelta: "999.00" },
    ], unitPrice: "999.00", customerEmail: "private@example.com" }];
    saveCustomerCart("restaurant-one:table-one", items);
    const [key, stored] = [...values.entries()][0];
    expect(stored).not.toContain("private@example.com");
    expect(stored).not.toContain("999.00");
    expect(readCustomerCart("restaurant-one:table-one")).toEqual(readCustomerCart("restaurant-one:table-one"));
    expect(readCustomerCart("restaurant-one:table-one")?.[0]).toMatchObject({ quantity: 2, notes: "No onions" });
    expect(readCustomerCart("restaurant-two:table-one")).toBeNull();
    expect(readCustomerCart("restaurant-one:table-two")).toBeNull();
    values.set(key, JSON.stringify({ ...JSON.parse(stored), expiresAt: 0 }));
    expect(readCustomerCart("restaurant-one:table-one")).toBeNull();
    expect(values.has(key)).toBe(false);
    values.set(key, "not json");
    expect(readCustomerCart("restaurant-one:table-one")).toBeNull();
    expect(values.has(key)).toBe(false);
    values.set(key, JSON.stringify({ expiresAt: Date.now() + 60000, items: [{ ...items[0], quantity: -1 }] }));
    expect(readCustomerCart("restaurant-one:table-one")).toBeNull();
    saveCustomerCart("restaurant-one:table-one", items);
    saveCustomerCart("restaurant-one:table-one", []);
    expect(readCustomerCart("restaurant-one:table-one")).toBeNull();
    saveCustomerCart("restaurant-one:table-one", items);
    clearCustomerCart("restaurant-one:table-one");
    expect(values.size).toBe(0);
  } finally {
    if (original) Object.defineProperty(globalThis, "window", original);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("staff cart storage is separate, expires and excludes identity or cached prices", () => {
  const values = new Map<string, string>();
  const original = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: { sessionStorage: {
    setItem: (key: string, value: string) => values.set(key, value),
    getItem: (key: string) => values.get(key) ?? null,
    removeItem: (key: string) => values.delete(key),
  } } });
  try {
    const items = [{ drinkId: "burger", quantity: 2, notes: "No onions", modifierSelections: [], customerName: "Private name", unitPrice: "999.00" }];
    saveStaffCart("restaurant:user:check", items);
    expect(readStaffCart("restaurant:user:check")).toEqual([{ drinkId: "burger", quantity: 2, notes: "No onions", modifierSelections: [] }]);
    expect(readCustomerCart("restaurant:user:check")).toBeNull();
    expect(readStaffCart("restaurant:another-user:check")).toBeNull();
    const [key, value] = [...values.entries()][0];
    expect(value).not.toContain("Private name");
    expect(value).not.toContain("999.00");
    values.set(key, JSON.stringify({ ...JSON.parse(value), expiresAt: 0 }));
    expect(readStaffCart("restaurant:user:check")).toBeNull();
    saveStaffCart("restaurant:user:check", items);
    clearStaffCart("restaurant:user:check");
    expect(values.size).toBe(0);
  } finally {
    if (original) Object.defineProperty(globalThis, "window", original);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("blocked browser storage does not prevent ordering or sign-in", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: {
    location: { pathname: "/order", search: "?qr=one" },
    get sessionStorage() { throw new Error("Storage disabled"); },
  } });
  try {
    const items = [{ drinkId: "burger", quantity: 1, notes: "", modifierSelections: [] }];
    expect(() => saveCustomerCart("one", items)).not.toThrow();
    expect(() => saveStaffCart("one", items)).not.toThrow();
    expect(() => clearStaffCart("one")).not.toThrow();
    expect(readStaffCart("one")).toBeNull();
    expect(() => clearCustomerCart("one")).not.toThrow();
    expect(() => saveCheckoutForSignIn(items)).not.toThrow();
    expect(readCustomerCart("one")).toBeNull();
    expect(takeCheckoutAfterSignIn()).toBeNull();
  } finally {
    if (original) Object.defineProperty(globalThis, "window", original);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
