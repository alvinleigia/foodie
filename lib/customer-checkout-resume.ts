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

// Only cart selections survive the OAuth round trip, never contact details or prices.
export function saveCheckoutForSignIn(items: ResumeItems) {
  window.sessionStorage.setItem(storageKey(), JSON.stringify({
    items: items.map((item) => ({
      drinkId: item.drinkId,
      quantity: item.quantity,
      notes: item.notes,
      modifierSelections: item.modifierSelections.map(({ groupId, modifierId, quantity }) => ({ groupId, modifierId, quantity })),
    })),
    expiresAt: Date.now() + 30 * 60 * 1000,
  }));
}

export function takeCheckoutAfterSignIn(): ResumeItems | null {
  try {
    const value = window.sessionStorage.getItem(storageKey());
    if (!value) return null;
    window.sessionStorage.removeItem(storageKey());
    const parsed = resumeSchema.safeParse(JSON.parse(value));
    return parsed.success && parsed.data.expiresAt > Date.now() ? parsed.data.items : null;
  } catch {
    return null;
  }
}
