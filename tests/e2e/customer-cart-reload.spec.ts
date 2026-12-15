import { expect, test, type Page } from "@playwright/test";

const fixtureUrl = process.env.E2E_CHECKOUT_STEPS_URL;

function url(params: Record<string, string> = {}) {
  const target = new URL(fixtureUrl!);
  for (const [key, value] of Object.entries(params)) target.searchParams.set(key, value);
  return target.toString();
}

async function addPlainItem(page: Page, name = "Test item 7") {
  await page.locator('[data-slot="menu-item-row"]').filter({ has: page.getByText(name, { exact: true }) })
    .getByRole("button", { name: "Add", exact: true }).click();
}

async function addBurger(page: Page) {
  await page.getByRole("button", { name: "Customize", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Customize item" });
  await dialog.getByRole("checkbox").first().check();
  await dialog.getByRole("button", { name: "Add to Cart", exact: true }).click();
}

async function storedCart(page: Page) {
  return page.evaluate(() => Object.entries(sessionStorage).filter(([key]) => key.startsWith("foodie-customer-cart:")));
}

test.describe("customer cart reload persistence", () => {
  test.skip(!fixtureUrl, "Set E2E_CHECKOUT_STEPS_URL to the isolated checkout fixture.");
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/orders**", (route) => route.fulfill({ status: 400, json: { error: "QA request rejected" } }));
  });

  for (const width of [390, 1440]) {
    test(`reload preserves quantities, distinct customizations and notes at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(url());
      await addPlainItem(page);
      await page.getByRole("button", { name: "Increase Test item 7 quantity", exact: true }).click();
      await page.getByRole("button", { name: "Increase Test item 7 quantity", exact: true }).click();
      await addBurger(page);
      await page.getByRole("button", { name: "Increase Test Burger quantity", exact: true }).click();
      await page.getByRole("button", { name: "Customize separately", exact: true }).click();
      const customization = page.getByRole("dialog", { name: "Customize item" });
      await customization.getByRole("checkbox").first().uncheck();
      await customization.getByRole("button", { name: "Add to Cart", exact: true }).click();
      await page.getByRole("button", { name: "View Cart", exact: true }).click();
      const cart = page.getByRole("dialog", { name: "Your cart" });
      const burgers = cart.locator('[data-slot="cart-line"]').filter({ has: page.getByText("Test Burger", { exact: true }) });
      await burgers.nth(0).getByLabel("Notes for this item", { exact: true }).fill("No onions");
      await burgers.nth(1).getByLabel("Notes for this item", { exact: true }).fill("No sauce");
      await page.reload();
      await page.getByRole("button", { name: "View Cart", exact: true }).click();
      await expect(cart.locator('[data-slot="cart-line"]')).toHaveCount(3);
      await expect(cart.getByText("5 item(s)", { exact: true })).toBeVisible();
      await expect(burgers.nth(0).getByLabel("Notes for this item", { exact: true })).toHaveValue("No onions");
      await expect(burgers.nth(0)).toContainText("Sauce: BBQ");
      await expect(burgers.nth(1).getByLabel("Notes for this item", { exact: true })).toHaveValue("No sauce");
      await expect(burgers.nth(1)).toContainText("No add-ons selected");
      await page.reload();
      await page.getByRole("button", { name: "View Cart", exact: true }).click();
      await expect(cart.getByText("5 item(s)", { exact: true })).toBeVisible();
    });
  }

  test("clearing the last item persists an empty cart", async ({ page }) => {
    await page.goto(url());
    await addPlainItem(page);
    await page.getByRole("button", { name: "View Cart", exact: true }).click();
    await page.getByRole("dialog", { name: "Your cart" }).getByRole("button", { name: "Remove", exact: true }).click();
    await expect.poll(() => storedCart(page)).toEqual([]);
    await page.reload();
    await expect(page.getByRole("button", { name: "View Cart", exact: true })).toHaveCount(0);
  });

  test("restoration uses current item and modifier prices and stock limits", async ({ page }) => {
    await page.goto(url());
    await addPlainItem(page);
    await page.getByRole("button", { name: "Increase Test item 7 quantity", exact: true }).click();
    await page.getByRole("button", { name: "Increase Test item 7 quantity", exact: true }).click();
    await addBurger(page);
    await page.goto(url({ mode: "updated-menu" }));
    await page.getByRole("button", { name: "View Cart", exact: true }).click();
    const cart = page.getByRole("dialog", { name: "Your cart" });
    await expect(cart.getByText("3 item(s)", { exact: true })).toBeVisible();
    await expect(cart.getByText("£23.00", { exact: true })).toBeVisible();
    await expect(cart.getByText("£7.00", { exact: true }).first()).toBeVisible();
    await expect(cart.getByText("£8.00", { exact: true })).toBeVisible();
    await expect(cart.getByText("+ £1.00", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Some quantities were adjusted to current availability. Please review your cart.", { exact: true })).toBeVisible();
  });

  test("unavailable products and modifier configurations are removed without losing other lines", async ({ page }) => {
    await page.goto(url());
    await addPlainItem(page);
    await addPlainItem(page, "Test item 6");
    await addBurger(page);
    await page.goto(url({ mode: "unavailable-menu" }));
    await page.getByRole("button", { name: "View Cart", exact: true }).click();
    const cart = page.getByRole("dialog", { name: "Your cart" });
    await expect(cart.locator('[data-slot="cart-line"]')).toHaveCount(1);
    await expect(cart).toContainText("Test item 6");
    await expect(page.getByText("Some items are no longer available. Please review your cart.", { exact: true })).toBeVisible();
  });

  test("carts remain separate between restaurants and ordering points", async ({ page }) => {
    await page.goto(url());
    await addPlainItem(page);
    const contexts: Record<string, string>[] = [{ organization: "another-restaurant" }, { qr: "another-ordering-point" }, { mode: "staff" }];
    for (const params of contexts) {
      await page.goto(url(params));
      await expect(page.getByRole("navigation", { name: "Menu categories" })).toBeVisible();
      await expect(page.getByRole("button", { name: "View Cart", exact: true })).toHaveCount(0);
    }
    await page.goto(url({ unrelated: "changed" }));
    await page.getByRole("button", { name: "View Cart", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Your cart" })).toContainText("Test item 7");
  });

  test("a menu fetch error does not erase the saved cart before retry succeeds", async ({ page }) => {
    await page.goto(url());
    await addPlainItem(page);
    const saved = await storedCart(page);
    let fail = true;
    await page.route("**/api/menu?**", (route) => route.fulfill(fail
      ? { status: 500, json: { error: "Menu temporarily unavailable" } }
      : { json: { categories: [{ id: "category-6", organizationId: "qa", name: "Category 7", isActive: true, items: [
        { id: "item-6", name: "Test item 7", price: "5.00", isActive: true, isSoldOut: false },
      ] }] } }));
    await page.goto(url({ mode: "remote-menu" }));
    await expect(page.getByText("Menu temporarily unavailable", { exact: true })).toBeVisible();
    expect(await storedCart(page)).toEqual(saved);
    fail = false;
    await page.reload();
    await page.getByRole("button", { name: "View Cart", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Your cart" })).toContainText("Test item 7");
  });

  test("failed checkout retains the cart, accepted checkout clears it before payment redirect", async ({ page }) => {
    await page.goto(url());
    await addPlainItem(page);
    async function checkout() {
      await page.getByRole("button", { name: "View Cart", exact: true }).click();
      await page.getByRole("button", { name: "Review Order", exact: true }).click();
      await page.getByRole("button", { name: "Guest checkout", exact: true }).click();
      await page.getByLabel("Full name", { exact: true }).fill("Guest Customer");
      await page.getByLabel("Email address", { exact: true }).fill("private@example.com");
      await page.getByRole("button", { name: "Proceed to Payment", exact: true }).click();
    }
    await checkout();
    await expect(page.getByText("QA request rejected", { exact: true })).toBeVisible();
    expect(JSON.stringify(await storedCart(page))).not.toContain("private@example.com");
    await page.reload();
    await page.route("**/api/orders**", (route) => route.fulfill({ json:
      new URL(route.request().url()).pathname.endsWith("/checkout")
        ? { state: "OPEN", checkoutUrl: url({ completed: "1" }) }
        : { orderId: "qa-order", customerToken: "qa-token", orderNo: 1, status: "PENDING", createdAt: new Date().toISOString(), checkoutUrl: url({ completed: "1" }) },
    }));
    await checkout();
    await expect(page).toHaveURL(url({ completed: "1" }));
    await expect.poll(() => storedCart(page)).toEqual([]);
    await expect(page.getByRole("button", { name: "View Cart", exact: true })).toHaveCount(0);
  });
});
