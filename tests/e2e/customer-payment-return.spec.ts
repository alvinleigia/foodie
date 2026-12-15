import { expect, test, type Page } from "@playwright/test";
import type { CustomerPaymentReview } from "@/lib/customer-payment-return";

const fixtureUrl = process.env.E2E_CHECKOUT_STEPS_URL;
const orderId = "12345678-1234-4234-8234-123456789012";
const stripeUrl = "https://checkout.stripe.com/c/pay/qa-original-session";
const returnPath = `/order/payment/return?order_id=${orderId}&qr=qa-checkout`;
const order = {
  orderId, orderNo: 42, organizationId: "qa", customerToken: "qa-secret-token",
  checkoutMode: "GUEST" as const, paymentTiming: "ONLINE" as const,
  customerName: "Guest Customer", customerEmail: "guest@example.com", customerPhone: null,
  fulfilmentType: "PICKUP" as const, categoryName: "Category 7", drinkName: "Test item 7",
  itemCount: 1, status: "PENDING" as const, createdAt: new Date().toISOString(),
  paymentStatus: "PENDING" as const, paymentAmount: "5.00", paymentCurrency: "GBP",
  items: [{ drinkId: "item-6", categoryId: "category-6", categoryName: "Category 7", drinkName: "Test item 7",
    quantity: 1, unitPrice: "5.00", notes: "No onions", taxRateBpsSnapshot: 0,
    taxableAmountSnapshot: "5.00", taxAmountSnapshot: "0.00", status: "PENDING" as const,
    startedAt: null, readyAt: null, deliveredAt: null, cancelledAt: null }],
};

async function mockPayment(page: Page) {
  const state = { creates: 0, checks: 0, stripeVisits: 0, paymentState: "OPEN" as CustomerPaymentReview["state"], fail: false, denied: false, tokens: [] as (string | undefined)[] };
  await page.route("**/api/orders**", async (route) => {
    if (new URL(route.request().url()).pathname.endsWith("/checkout")) {
      state.checks++;
      state.tokens.push(route.request().postDataJSON()?.customerToken);
      if (state.denied) return route.fulfill({ status: 404, json: { error: "Payment could not be found." } });
      if (state.fail) return route.fulfill({ status: 503, json: { error: "Unable to check your payment. Please try again." } });
      return route.fulfill({ json: {
        order, state: state.paymentState,
        checkoutUrl: state.paymentState === "OPEN" ? stripeUrl : null,
        confirmationHref: "/order/payment/success?session_id=cs_qa&qr=qa-checkout",
      } });
    }
    if (route.request().method() !== "POST") return route.fulfill({ json: { orders: [] } });
    state.creates++;
    return route.fulfill({ json: { ...order, checkoutUrl: stripeUrl } });
  });
  await page.route("https://checkout.stripe.com/**", (route) => {
    if (route.request().url() !== stripeUrl) return route.abort();
    state.stripeVisits++;
    return route.fulfill({ contentType: "text/html", body: `<h1>Mock secure payment</h1><a href="${new URL(returnPath, fixtureUrl!).toString()}">Back to merchant</a>` });
  });
  return state;
}

async function startPayment(page: Page, mode = "guest") {
  const start = new URL(fixtureUrl!);
  start.searchParams.set("mode", mode);
  await page.goto(start.toString());
  await page.locator('[data-slot="menu-item-row"]').filter({ has: page.getByText("Test item 7", { exact: true }) })
    .getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("button", { name: "View Cart", exact: true }).click();
  await page.getByLabel("Notes for this item", { exact: true }).fill("No onions");
  await page.getByRole("button", { name: "Review Order", exact: true }).click();
  if (mode === "guest") {
    await page.getByRole("button", { name: "Guest checkout", exact: true }).click();
    await page.getByLabel("Full name", { exact: true }).fill(order.customerName);
    await page.getByLabel("Email address", { exact: true }).fill(order.customerEmail);
  }
  await page.getByRole("button", { name: "Proceed to Payment", exact: true }).click();
  await expect(page).toHaveURL(stripeUrl);
}

test.describe("saved customer payment return", () => {
  test.skip(!fixtureUrl, "Set E2E_CHECKOUT_STEPS_URL to the isolated checkout fixture.");

  for (const width of [390, 1440]) {
    test(`guest browser Back and Stripe Back resume the same order at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      const state = await mockPayment(page);
      await startPayment(page);
      expect(state.creates).toBe(1);
      await page.goBack();
      await expect(page).toHaveURL(new URL(returnPath, fixtureUrl!).toString());
      await expect(page.getByRole("heading", { name: "Review and pay", exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Continue to payment", exact: true })).toBeEnabled();
      await expect(page.getByRole("button", { name: "Guest checkout", exact: true })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Sign in", exact: true })).toHaveCount(0);
      await expect(page.getByRole("region", { name: "Order summary" })).toContainText("Test item 7 x1");
      await expect(page.getByRole("region", { name: "Order summary" })).toContainText("No onions");
      await expect(page.getByText("guest@example.com", { exact: true })).toBeVisible();
      await page.reload();
      await expect(page.getByRole("button", { name: "Continue to payment", exact: true })).toBeEnabled();
      expect(state.stripeVisits).toBe(1);
      await page.getByRole("button", { name: "Continue to payment", exact: true }).click();
      await expect(page).toHaveURL(stripeUrl);
      await page.getByRole("link", { name: "Back to merchant" }).click();
      await expect(page.getByRole("button", { name: "Continue to payment", exact: true })).toBeEnabled();
      expect(state.creates).toBe(1);
      expect(state.stripeVisits).toBe(2);
      expect(state.tokens.every((token) => token === order.customerToken)).toBe(true);
      expect(page.url()).not.toContain(order.customerToken);
      await page.screenshot({ path: `test-results/payment-return-${width}.png`, fullPage: true });
      const layout = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        card: document.querySelector('[data-slot="card"]')?.getBoundingClientRect().top ?? 0,
        header: document.querySelector('[data-slot="customer-order-header"]')?.getBoundingClientRect().bottom ?? 0,
      }));
      expect(layout.overflow).toBe(false);
      expect(layout.card - layout.header).toBeGreaterThanOrEqual(15);
    });
  }

  test("account checkout returns to saved payment review instead of starting checkout again", async ({ page }) => {
    const state = await mockPayment(page);
    await startPayment(page, "account");
    await page.goBack();
    await expect(page.getByRole("button", { name: "Continue to payment", exact: true })).toBeEnabled();
    expect(state.creates).toBe(1);
  });

  for (const paymentState of ["PAID", "CONFIRMING", "CLOSED"] as const) {
    test(`${paymentState} after returning from Stripe never allows another payment`, async ({ page }) => {
      const state = await mockPayment(page);
      await startPayment(page);
      state.paymentState = paymentState;
      await page.goBack();
      await expect(page.getByRole("heading", { name: paymentState === "PAID" ? "Payment confirmed" : paymentState === "CONFIRMING" ? "Confirming your payment" : "Payment is no longer available", exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Continue to payment", exact: true })).toHaveCount(0);
      expect(state.creates).toBe(1);
      expect(state.stripeVisits).toBe(1);
    });
  }

  test("continue rechecks session status before opening Stripe", async ({ page }) => {
    const state = await mockPayment(page);
    await startPayment(page);
    await page.goBack();
    await expect(page.getByRole("button", { name: "Continue to payment", exact: true })).toBeEnabled();
    state.paymentState = "CONFIRMING";
    await page.getByRole("button", { name: "Continue to payment", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Confirming your payment", exact: true })).toBeVisible();
    expect(state.stripeVisits).toBe(1);
    expect(state.creates).toBe(1);
  });

  test("temporary payment lookup failure is retryable without creating another order", async ({ page }) => {
    const state = await mockPayment(page);
    await startPayment(page);
    state.fail = true;
    await page.goBack();
    await expect(page.getByRole("alert", { name: "Payment error" })).toContainText("Unable to check your payment");
    state.fail = false;
    await page.getByRole("button", { name: "Check payment status", exact: true }).click();
    await expect(page.getByRole("button", { name: "Continue to payment", exact: true })).toBeEnabled();
    expect(state.creates).toBe(1);
    expect(state.stripeVisits).toBe(1);
  });

  test("BFCache pageshow rechecks payment and clears the redirecting state", async ({ page }) => {
    const state = await mockPayment(page);
    await startPayment(page);
    await page.goBack();
    await expect(page.getByRole("button", { name: "Continue to payment", exact: true })).toBeEnabled();
    state.paymentState = "PAID";
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    await expect(page.getByRole("heading", { name: "Payment confirmed", exact: true })).toBeVisible();
    expect(state.stripeVisits).toBe(1);
  });

  test("a denied lookup exposes neither saved order details nor a payment URL", async ({ page }) => {
    const state = await mockPayment(page);
    state.denied = true;
    await page.goto(new URL(returnPath, fixtureUrl!).toString());
    await expect(page.getByRole("alert", { name: "Payment error" })).toContainText("Payment could not be found");
    await expect(page.getByRole("region", { name: "Order summary" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Continue to payment", exact: true })).toHaveCount(0);
    expect(state.creates).toBe(0);
    expect(state.stripeVisits).toBe(0);
  });

  test("guest payment still returns when local order-history storage is blocked", async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(window, "localStorage", { get() { throw new Error("Storage blocked"); } }));
    const state = await mockPayment(page);
    await startPayment(page);
    await page.goBack();
    await expect(page.getByRole("button", { name: "Continue to payment", exact: true })).toBeEnabled();
    expect(state.tokens.every((token) => token === order.customerToken)).toBe(true);
    expect(state.creates).toBe(1);
  });

  test("going further back cannot reopen the submitted cart as a new order", async ({ page }) => {
    const state = await mockPayment(page);
    await startPayment(page);
    await page.goBack();
    await expect(page.getByRole("button", { name: "Continue to payment", exact: true })).toBeEnabled();
    await page.goBack();
    await expect(page.getByRole("navigation", { name: "Menu categories" })).toBeVisible();
    await expect(page.getByRole("button", { name: "View Cart", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Proceed to Payment", exact: true })).toHaveCount(0);
    expect(state.creates).toBe(1);
  });
});
