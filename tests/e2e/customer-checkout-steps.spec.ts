import { expect, test, type Page } from "@playwright/test";

// Mount tests/fixtures/CheckoutStepsPreview in a temporary local route, never production.
const fixtureUrl = process.env.E2E_CHECKOUT_STEPS_URL;

async function openCheckout(page: Page, mode = "guest") {
  const url = new URL(fixtureUrl!);
  url.searchParams.set("mode", mode);
  await page.goto(url.toString());
  await page.getByRole("button", { name: "Add", exact: true }).last().click();
  await page.getByRole("button", { name: "View Cart", exact: true }).click();
  await page.getByRole("button", { name: "Review Order", exact: true }).click();
}

test.describe("separate customer checkout access", () => {
  test.skip(!fixtureUrl, "Set E2E_CHECKOUT_STEPS_URL to the isolated checkout fixture.");
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/orders?**", (route) => route.fulfill({ status: 400, json: { error: "QA request captured" } }));
  });

  for (const width of [390, 1440]) {
    for (const mode of ["guest", "staff"]) {
      test(`ready-time labels match order-type font size for ${mode} at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await openCheckout(page, mode);
        if (mode === "guest") await page.getByRole("button", { name: "Guest checkout", exact: true }).click();
        const takeaway = page.locator("label").filter({ has: page.getByRole("radio", { name: "Takeaway", exact: true }) });
        await takeaway.click();
        const fontSize = await takeaway.locator("span").last().evaluate((element) => getComputedStyle(element).fontSize);
        expect(fontSize).toBe(width < 640 ? "12px" : "14px");
        for (const name of ["ASAP", "Schedule"]) {
          const button = page.getByRole("button", { name, exact: true });
          await expect(button).toBeVisible();
          expect(await button.evaluate((element) => getComputedStyle(element).fontSize)).toBe(fontSize);
        }
        await page.getByRole("button", { name: "Schedule", exact: true }).click();
        await expect(page.getByLabel(mode === "staff" ? "Promised time" : "Requested time", { exact: true })).toBeVisible();
        expect(await page.getByRole("button", { name: "Schedule", exact: true }).evaluate((element) => getComputedStyle(element).fontSize)).toBe(fontSize);
        await page.screenshot({ path: test.info().outputPath("ready-time-font-size.png"), fullPage: true });
        await page.getByRole("button", { name: "ASAP", exact: true }).click();
        await expect(page.getByLabel(mode === "staff" ? "Promised time" : "Requested time", { exact: true })).toHaveCount(0);
      });
    }

    test(`guest access precedes review, validates details and preserves history at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await openCheckout(page);
      await expect(page.getByRole("heading", { name: "Continue to checkout", exact: true })).toBeInViewport();
      await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
      await expect(page.getByText("Order summary", { exact: true })).toHaveCount(0);
      await expect(page.getByRole("radio", { name: "Takeaway", exact: true })).toHaveCount(0);
      await expect(page.getByLabel("Full name", { exact: true })).toHaveCount(0);
      await page.screenshot({ path: test.info().outputPath("checkout-access.png"), fullPage: true });
      await page.getByRole("button", { name: "Guest checkout", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Review and pay", exact: true })).toBeInViewport();
      await expect(page.getByRole("button", { name: "Sign in", exact: true })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Pay at collection", exact: true })).toHaveCount(0);
      await page.getByRole("button", { name: "Proceed to Payment", exact: true }).click();
      await expect(page.getByText("Enter your full name.", { exact: true })).toBeVisible();
      await page.getByLabel("Full name", { exact: true }).fill("Guest Customer");
      await page.getByLabel("Email address", { exact: true }).fill("guest@example.com");
      await page.getByRole("button", { name: "Back to checkout", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Continue to checkout", exact: true })).toBeVisible();
      await page.evaluate(() => history.forward());
      await expect(page.getByLabel("Full name", { exact: true })).toHaveValue("Guest Customer");
      await expect(page.getByLabel("Email address", { exact: true })).toHaveValue("guest@example.com");
      expect(await page.evaluate(() => JSON.stringify(history.state))).not.toContain("guest@example.com");
      const requestPromise = page.waitForRequest((request) => request.url().includes("/api/orders?") && request.method() === "POST");
      await page.getByRole("button", { name: "Proceed to Payment", exact: true }).click();
      expect((await requestPromise).postDataJSON()).toMatchObject({
        checkoutMode: "GUEST", paymentTiming: "ONLINE", fulfilmentType: "PICKUP",
        customerContact: { name: "Guest Customer", email: "guest@example.com" },
      });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: test.info().outputPath("guest-review.png"), fullPage: true });
    });

    test(`signed-in checkout uses account details and pay-later options at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await openCheckout(page, "account");
      await expect(page.getByRole("heading", { name: "Review and pay", exact: true })).toBeVisible();
      await expect(page.getByLabel("Full name", { exact: true })).toHaveCount(0);
      await expect(page.getByRole("region", { name: "Account details" })).toContainText("demo@example.com");
      await page.getByRole("button", { name: "Pay at collection", exact: true }).click();
      const requestPromise = page.waitForRequest((request) => request.url().includes("/api/orders?") && request.method() === "POST");
      await page.getByRole("button", { name: "Place Order", exact: true }).click();
      expect((await requestPromise).postDataJSON()).toMatchObject({ checkoutMode: "ACCOUNT", paymentTiming: "PAY_LATER" });
      await page.locator("label").filter({ has: page.getByRole("radio", { name: "Delivery", exact: true }) }).click();
      await expect(page.getByRole("button", { name: "Complete account details", exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Complete account details", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Continue to checkout", exact: true })).toBeVisible();
      await page.getByLabel("Mobile number (required)", { exact: true }).fill("07123456789");
      await page.getByRole("button", { name: "Continue to review", exact: true }).click();
      await expect(page.getByLabel("Address line 1", { exact: true })).toBeVisible();
      await expect(page.getByLabel("Full name", { exact: true })).toHaveCount(0);
      await page.screenshot({ path: test.info().outputPath("account-review.png"), fullPage: true });
    });
  }

  test("fulfilment types respect the chosen guest/account mode", async ({ page }) => {
    await openCheckout(page, "restricted");
    await page.getByRole("button", { name: "Guest checkout", exact: true }).click();
    await expect(page.getByRole("radio", { name: "Delivery", exact: true })).toBeChecked();
    await expect(page.getByRole("radio", { name: "Takeaway", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Back to checkout", exact: true }).click();
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("button", { name: "Email me a code", exact: true })).toBeVisible();
  });

  for (const { code, name, width } of [
    { code: "GB", name: "United Kingdom", width: 390 },
    { code: "IN", name: "India", width: 1440 },
  ]) {
    test(`delivery country displays names, defaults to ${code} and submits the selected code`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const url = new URL(fixtureUrl!);
      url.searchParams.set("country", code);
      await page.goto(url.toString());
      await page.getByRole("button", { name: "Add", exact: true }).last().click();
      await page.getByRole("button", { name: "View Cart", exact: true }).click();
      await page.getByRole("button", { name: "Review Order", exact: true }).click();
      await page.getByRole("button", { name: "Guest checkout", exact: true }).click();
      await page.locator("label").filter({ has: page.getByRole("radio", { name: "Delivery", exact: true }) }).click();
      const country = page.getByRole("combobox", { name: "Country", exact: true });
      await expect(country).toHaveText(name);
      await expect(page.getByLabel("Country code", { exact: true })).toHaveCount(0);
      await country.click();
      await page.getByRole("option", { name: "Ireland", exact: true }).click();
      await expect(country).toHaveText("Ireland");
      await expect(page.getByRole("combobox", { name: "Phone country", exact: true })).toContainText(code);
      await page.getByLabel("Full name", { exact: true }).fill("Guest Customer");
      await page.getByLabel("Email address (required)", { exact: true }).fill("guest@example.com");
      await page.getByLabel("Mobile number (required)", { exact: true }).fill(code === "GB" ? "07123456789" : "9876543210");
      await page.getByLabel("Address line 1", { exact: true }).fill("1 Test Street");
      await page.getByLabel("Town or city", { exact: true }).fill("Dublin");
      await page.getByLabel("Postcode", { exact: true }).fill("D02 X285");
      const requestPromise = page.waitForRequest((request) => request.url().includes("/api/orders?") && request.method() === "POST");
      await page.getByRole("button", { name: "Proceed to Payment", exact: true }).click();
      expect((await requestPromise).postDataJSON()).toMatchObject({
        fulfilmentType: "DELIVERY", deliveryAddress: { countryCode: "IE" },
      });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  }

  test("Forward restores the guest checkout mode after trying sign-in", async ({ page }) => {
    await openCheckout(page);
    await page.getByRole("button", { name: "Guest checkout", exact: true }).click();
    await page.getByLabel("Full name", { exact: true }).fill("Guest Customer");
    await page.getByRole("button", { name: "Back to checkout", exact: true }).click();
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("button", { name: "Email me a code", exact: true })).toBeVisible();
    await page.evaluate(() => history.forward());
    await expect(page.getByLabel("Full name", { exact: true })).toHaveValue("Guest Customer");
    await expect(page.getByText("Guest orders require online payment. No account will be created.", { exact: true })).toBeVisible();
  });

  test("missing account details are completed before review", async ({ page }) => {
    await openCheckout(page, "missing");
    await expect(page.getByRole("heading", { name: "Continue to checkout", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Continue to review", exact: true }).click();
    await expect(page.getByText("Enter your full name.", { exact: true })).toBeVisible();
    await page.getByLabel("Full name", { exact: true }).fill("Demo Customer");
    await page.getByRole("button", { name: "Continue to review", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Review and pay", exact: true })).toBeVisible();
  });

  test("pay-later-only restaurants do not offer guest checkout", async ({ page }) => {
    await openCheckout(page, "pay-later");
    await expect(page.getByRole("button", { name: "Guest checkout", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Place Order", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Pay online", exact: true })).toHaveCount(0);
  });

  test("staff ordering bypasses customer access", async ({ page }) => {
    await openCheckout(page, "staff");
    await expect(page.getByRole("heading", { name: "Confirm order", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Guest checkout", exact: true })).toHaveCount(0);
    await expect(page.getByLabel("Customer name or table number", { exact: true })).toBeVisible();
  });

  test("OAuth round trip restores the cart without storing identity or prices", async ({ page }) => {
    await openCheckout(page);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    const url = page.url();
    await page.route("**/api/customer/auth/oauth-context?**", async (route) => {
      await page.context().addCookies([{ name: "qa-signed-in", value: "1", url }]);
      await route.fulfill({ json: { authorizationUrl: url } });
    });
    await page.getByRole("button", { name: "Google", exact: true }).click();
    await expect(page.getByText("Signed in as Demo Customer", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Continue to review", exact: true }).click();
    await expect(page.getByText("Order summary", { exact: true })).toBeVisible();
    await expect(page.getByRole("complementary")).toContainText("Test item 7");
    expect(await page.evaluate(() => Object.keys(sessionStorage).filter((key) => key.startsWith("foodie-checkout-sign-in:")))).toEqual([]);
  });

  test("email OTP updates the session without losing the cart", async ({ page }) => {
    await openCheckout(page);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.route("**/api/customer/auth/request-code?**", (route) => route.fulfill({ json: { ok: true } }));
    await page.route("**/api/auth/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith("/providers")) {
        await route.fulfill({ json: { "customer-email-otp": { id: "customer-email-otp", type: "credentials" } } });
      } else if (path.endsWith("/csrf")) {
        await route.fulfill({ json: { csrfToken: "qa" } });
      } else if (path.includes("/callback/")) {
        expect(new URLSearchParams(route.request().postData()!).get("email")).toBe("demo@example.com");
        await page.context().addCookies([{ name: "qa-signed-in", value: "1", url: page.url() }]);
        await route.fulfill({ json: { url: page.url() } });
      } else {
        await route.fulfill({ json: null });
      }
    });
    await page.getByLabel("Email address", { exact: true }).fill("demo@example.com");
    await page.getByRole("button", { name: "Email me a code", exact: true }).click();
    await page.getByLabel("Six-digit code", { exact: true }).fill("123456");
    await page.getByRole("button", { name: "Verify code", exact: true }).click();
    await expect(page.getByText("Signed in as Demo Customer", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Full name", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Continue to review", exact: true }).click();
    await expect(page.getByRole("complementary")).toContainText("Test item 7");
  });
});
