import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const fixtureUrl = process.env.E2E_CHECKOUT_STEPS_URL;
function url(params: Record<string, string> = {}) {
  const target = new URL(fixtureUrl!);
  target.searchParams.set("mode", "staff");
  for (const [key, value] of Object.entries(params)) target.searchParams.set(key, value);
  return target.toString();
}
async function addItem(page: Page, name = "Test item 7") {
  await page.locator('[data-slot="menu-item-row"]').filter({ has: page.getByText(name, { exact: true }) })
    .getByRole("button", { name: "Add", exact: true }).click();
}
async function storedCart(page: Page) {
  return page.evaluate(() => Object.entries(sessionStorage).filter(([key]) => key.startsWith("foodie-staff-cart:")));
}
async function confirm(page: Page) {
  await page.getByRole("button", { name: "View Cart", exact: true }).click();
  await page.getByRole("button", { name: "Review Order", exact: true }).click();
  await page.getByLabel("Customer name or table number", { exact: true }).fill("QA Table");
  await page.getByRole("button", { name: "Confirm Order", exact: true }).click();
}

test("staff cart ownership is supplied by authenticated server context", () => {
  const page = readFileSync("app/restaurants/[restaurantSlug]/order/page.tsx", "utf8");
  const wrapper = readFileSync("components/order/CustomerOrderPage.tsx", "utf8");
  const legacyContext = readFileSync("lib/public-order-route-context.ts", "utf8");
  expect(page).toContain("id: session.user.id");
  expect(wrapper).toContain("staffUserId={user?.id}");
  expect(legacyContext).toContain("id: session.user.id");
});

test.describe("staff cart reload persistence", () => {
  test.skip(!fixtureUrl, "Set E2E_CHECKOUT_STEPS_URL to the isolated checkout fixture.");
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/orders**", route => route.fulfill({ status: 400, json: { error: "QA request rejected" } }));
    await page.route("**/api/customer/search**", route => route.fulfill({ json: { customers: [] } }));
  });

  for (const width of [390, 1440]) {
    test(`staff cart quantities, add-ons and notes survive repeated refresh at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(url());
      await addItem(page);
      await page.getByRole("button", { name: "Increase Test item 7 quantity", exact: true }).click();
      await page.getByRole("button", { name: "Customize", exact: true }).click();
      await page.getByRole("dialog", { name: "Customize item" }).getByRole("checkbox").first().check();
      await page.getByRole("button", { name: "Add to Cart", exact: true }).click();
      await page.getByRole("button", { name: "View Cart", exact: true }).click();
      const cart = page.getByRole("dialog", { name: "Your cart" });
      const burger = cart.locator('[data-slot="cart-line"]').filter({ has: page.getByText("Test Burger", { exact: true }) });
      await burger.getByLabel("Notes for this item", { exact: true }).fill("No onions");
      for (let reload = 0; reload < 2; reload++) {
        await page.reload();
        await expect(page.locator('[data-slot="menu-item-row"][data-selected="true"]')).toHaveCount(2);
        await page.getByRole("button", { name: "View Cart", exact: true }).click();
        await expect(cart.locator('[data-slot="cart-line"]')).toHaveCount(2);
        await expect(cart.getByText("3 item(s)", { exact: true })).toBeVisible();
        await expect(burger).toContainText("Sauce: BBQ");
        await expect(burger.getByLabel("Notes for this item", { exact: true })).toHaveValue("No onions");
      }
    });
  }

  test("staff drafts are isolated by restaurant, user, open check and customer mode", async ({ page }) => {
    await page.goto(url());
    await addItem(page);
    const contexts: Record<string, string>[] = [
      { staffUserId: "another-staff-user" }, { organization: "another-restaurant" },
      { openOrderId: "open-check-a" }, { openOrderId: "open-check-b" }, { mode: "guest" },
    ];
    for (const params of contexts) {
      await page.goto(url(params));
      await expect(page.getByRole("navigation", { name: "Menu categories" })).toBeVisible();
      await expect(page.getByRole("button", { name: "View Cart", exact: true })).toHaveCount(0);
      await addItem(page, "Test item 6");
    }
    await page.goto(url());
    await page.getByRole("button", { name: "View Cart", exact: true }).click();
    const cart = page.getByRole("dialog", { name: "Your cart" });
    await expect(cart).toContainText("Test item 7");
    await expect(cart.getByText("Test item 6", { exact: true })).toHaveCount(0);
    await page.goto(url({ openOrderId: "open-check-a" }));
    await page.reload();
    await page.getByRole("button", { name: "View Cart", exact: true }).click();
    await expect(cart).toContainText("Test item 6");
    await expect(cart.getByText("Test item 7", { exact: true })).toHaveCount(0);
  });

  test("restoration uses current prices and stock instead of cached prices", async ({ page }) => {
    await page.goto(url());
    await addItem(page);
    await page.getByRole("button", { name: "Increase Test item 7 quantity", exact: true }).click();
    await page.getByRole("button", { name: "Increase Test item 7 quantity", exact: true }).click();
    await page.goto(url({ menuVariant: "updated-menu" }));
    await page.getByRole("button", { name: "View Cart", exact: true }).click();
    const cart = page.getByRole("dialog", { name: "Your cart" });
    await expect(cart.getByText("2 item(s)", { exact: true })).toBeVisible();
    await expect(cart.getByText("GBP 14.00", { exact: true })).toHaveCount(2);
    await expect(cart.getByText("GBP 14.00", { exact: true }).first()).toBeVisible();
  });

  test("removing the last item survives refresh", async ({ page }) => {
    await page.goto(url());
    await addItem(page);
    await page.getByRole("button", { name: "View Cart", exact: true }).click();
    await page.getByRole("button", { name: "Remove", exact: true }).click();
    await expect.poll(() => storedCart(page)).toEqual([]);
    await page.reload();
    await expect(page.getByRole("button", { name: "View Cart", exact: true })).toHaveCount(0);
  });

  test("a rejected staff order retains the draft; an accepted order clears it", async ({ page }) => {
    await page.goto(url());
    await addItem(page);
    await confirm(page);
    await expect(page.getByText("QA request rejected", { exact: true })).toBeVisible();
    expect(JSON.stringify(await storedCart(page))).not.toContain("QA Table");
    await page.reload();
    await page.route("**/api/orders**", route => route.fulfill({ json: {
      orderId: "qa-order", customerToken: "qa-token", orderNo: 42, status: "PENDING", createdAt: new Date().toISOString(), checkoutUrl: null,
    } }));
    await confirm(page);
    await expect.poll(() => storedCart(page)).toEqual([]);
    await page.reload();
    await expect(page.getByRole("button", { name: "View Cart", exact: true })).toHaveCount(0);
  });

  test("offline queuing clears the draft without creating a second queued order on reload", async ({ page }) => {
    await page.goto(url());
    await addItem(page);
    await page.route("**/api/orders**", route => route.abort());
    await confirm(page);
    await expect(page.getByText("Connection lost. Order saved on this device and will sync automatically.", { exact: true })).toBeVisible();
    await expect.poll(() => storedCart(page)).toEqual([]);
    await page.reload();
    await expect(page.getByRole("button", { name: "View Cart", exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("foodie:offline-staff-orders:v1") ?? "[]").length)).toBe(1);
  });

  test("missing staff identity does not restore another user's draft", async ({ page }) => {
    await page.goto(url());
    await addItem(page);
    await page.goto(url({ staffUserId: "" }));
    await expect(page.getByRole("navigation", { name: "Menu categories" })).toBeVisible();
    await expect(page.getByRole("button", { name: "View Cart", exact: true })).toHaveCount(0);
  });

  test("accepted additions clear only that open check draft", async ({ page }) => {
    await page.goto(url());
    await addItem(page);
    await page.goto(url({ openOrderId: "open-check-a" }));
    await addItem(page, "Test item 6");
    await page.route("**/api/orders**", route => route.fulfill({ json: { orderId: "open-check-a", orderNo: 42 } }));
    await page.route("**/restaurants/qa-restaurant/orders**", route => route.fulfill({ contentType: "text/html", body: "<h1>Mock staff orders</h1>" }));
    await page.getByRole("button", { name: "View Cart", exact: true }).click();
    await page.getByRole("button", { name: "Review Order", exact: true }).click();
    await page.getByRole("button", { name: "Add Items", exact: true }).click();
    await expect(page).toHaveURL(/\/restaurants\/qa-restaurant\/orders$/);
    await page.goto(url({ openOrderId: "open-check-a" }));
    await expect(page.getByRole("button", { name: "View Cart", exact: true })).toHaveCount(0);
    await page.goto(url());
    await page.getByRole("button", { name: "View Cart", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Your cart" })).toContainText("Test item 7");
  });

  test("failed open check additions stay in the draft instead of the offline queue", async ({ page }) => {
    await page.goto(url({ openOrderId: "open-check-a" }));
    await addItem(page);
    await page.route("**/api/orders**", route => route.abort());
    await page.getByRole("button", { name: "View Cart", exact: true }).click();
    await page.getByRole("button", { name: "Review Order", exact: true }).click();
    await page.getByRole("button", { name: "Add Items", exact: true }).click();
    await expect(page.getByText("Reconnect before adding items to an open dine-in check.", { exact: true })).toBeVisible();
    await page.reload();
    await page.getByRole("button", { name: "View Cart", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Your cart" })).toContainText("Test item 7");
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("foodie:offline-staff-orders:v1") ?? "[]").length)).toBe(0);
  });
});
