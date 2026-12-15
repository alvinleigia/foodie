import { z } from "zod";

const resumeSchema = z.object({
  expiresAt: z.number(),
  items: z.array(z.object({
    drinkId: z.string(),
    quantity: z.number().int().min(1).max(10000),
    notes: z.string().max(2000),
    modifierSelections: z.array(z.object({
      groupId: z.string(),
      modifierId: z.string(),
      quantity: z.number().int().min(1).max(100),
    })).max(100),
  })).min(1).max(200),
});

type ResumeItems = z.infer<typeof resumeSchema>["items"];

function storageKey() {
  return `foodie-checkout-sign-in:${window.location.pathname}${window.location.search}`;
}

function saveSelections(key: string, items: ResumeItems, lifetimeMs: number) {
  try {
    if (!items.length) {
      window.sessionStorage.removeItem(key);
      return;
    }
    window.sessionStorage.setItem(key, JSON.stringify({
      items: items.map((item) => ({
        drinkId: item.drinkId,
        quantity: item.quantity,
        notes: item.notes,
        modifierSelections: item.modifierSelections.map(({ groupId, modifierId, quantity }) => ({ groupId, modifierId, quantity })),
      })),
      expiresAt: Date.now() + lifetimeMs,
    }));
  } catch {
    // Ordering must still work when browser storage is unavailable.
  }
}

function readSelections(key: string, singleUse = false): ResumeItems | null {
  try {
    const value = window.sessionStorage.getItem(key);
    if (!value) return null;
    if (singleUse) window.sessionStorage.removeItem(key);
    const parsed = resumeSchema.safeParse(JSON.parse(value));
    if (parsed.success && parsed.data.expiresAt > Date.now()) return parsed.data.items;
  } catch {
    // Invalid saved data is discarded rather than blocking the menu.
  }
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Storage may be disabled by the browser.
  }
  return null;
}

// Store selections only, never customer contact details or cached prices.
export function saveCheckoutForSignIn(items: ResumeItems) {
  saveSelections(storageKey(), items, 30 * 60 * 1000);
}

export function takeCheckoutAfterSignIn(): ResumeItems | null {
  return readSelections(storageKey(), true);
}

export function saveCustomerCart(scope: string, items: ResumeItems) {
  saveSelections(`foodie-customer-cart:${scope}`, items, 24 * 60 * 60 * 1000);
}

export function readCustomerCart(scope: string): ResumeItems | null {
  return readSelections(`foodie-customer-cart:${scope}`);
}

export function clearCustomerCart(scope: string) {
  clearSelections(`foodie-customer-cart:${scope}`);
}

export function saveStaffCart(scope: string, items: ResumeItems) {
  saveSelections(`foodie-staff-cart:${scope}`, items, 24 * 60 * 60 * 1000);
}

export function readStaffCart(scope: string): ResumeItems | null {
  return readSelections(`foodie-staff-cart:${scope}`);
}

export function clearStaffCart(scope: string) {
  clearSelections(`foodie-staff-cart:${scope}`);
}

function clearSelections(key: string) {
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Storage may be disabled by the browser.
  }
}
