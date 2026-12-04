import { expect, test } from "@playwright/test";

const fixtureUrl = process.env.E2E_CHECKOUT_STEPS_URL;

test.describe("customer checkout bottom controls", () => {
  test.skip(!fixtureUrl, "Set E2E_CHECKOUT_STEPS_URL to the isolated checkout fixture.");

  for (const viewport of [{ width: 360, height: 800 }, { width: 390, height: 844 }]) {
    test(`mobile browser bars do not leave space below access card at ${viewport.width}px`, async ({ browser }) => {
      const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
      try {
        const page = await context.newPage();
        await page.route("**/api/orders**", (route) => route.abort());
        await page.goto(fixtureUrl!);
        // Headless browsers have no address bar: model legacy vh retaining its
        // larger height while the visible (dynamic) viewport becomes shorter.
        await page.addStyleTag({ content: "@layer utilities { .min-h-screen { min-height: calc(100dvh + var(--qa-browser-bars, 0px)); } }" });
        await page.getByRole("button", { name: "Add", exact: true }).last().click();
        await page.getByRole("button", { name: "View Cart", exact: true }).click();
        await page.getByRole("button", { name: "Review Order", exact: true }).click();
        const card = page.locator('[data-slot="customer-checkout-content"] [data-slot="card"]').first();
        const actions = page.locator('[data-slot="customer-checkout-actions"]');
        for (const toolbarHeight of [96, 0, 120]) {
          await page.setViewportSize({ width: viewport.width, height: viewport.height - toolbarHeight });
          await page.evaluate((height) => document.documentElement.style.setProperty("--qa-browser-bars", `${height}px`), toolbarHeight);
          await expect.poll(async () => {
            await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
            const box = (await card.boundingBox())!;
            return Math.round((await actions.boundingBox())!.y - box.y - box.height);
          }).toBe(16);
          if (viewport.height - toolbarHeight >= 740) {
            expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(1);
          }
          await page.screenshot({ path: test.info().outputPath(`access-browser-bars-${toolbarHeight}.png`) });
        }
        await page.getByRole("button", { name: "Sign in", exact: true }).click();
        await page.getByRole("button", { name: "Email me a code", exact: true }).scrollIntoViewIfNeeded();
        await expect(actions).toBeInViewport();
        await page.getByRole("button", { name: "Guest checkout", exact: true }).click();
        await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
        await expect.poll(async () => {
          const box = (await card.boundingBox())!;
          return Math.round((await actions.boundingBox())!.y - box.y - box.height);
        }).toBe(16);
        await actions.getByRole("button", { name: "Back to checkout", exact: true }).click();
        await expect.poll(async () => {
          await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
          const box = (await card.boundingBox())!;
          return Math.round((await actions.boundingBox())!.y - box.y - box.height);
        }).toBe(16);
      } finally {
        await context.close();
      }
    });
  }

  for (const viewport of [
    { width: 320, height: 740 },
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1440, height: 900 },
    { width: 900, height: 440 },
  ]) {
    test(`full-height access card and fixed actions at ${viewport.width}x${viewport.height}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.route("**/api/orders**", (route) => route.abort());
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(fixtureUrl!);
      const header = page.locator('[data-slot="customer-order-header"]');
      await expect(header).toHaveCSS("position", "static");
      await page.getByRole("button", { name: "Add", exact: true }).last().click();
      await page.getByRole("button", { name: "View Cart", exact: true }).click();
      await page.getByRole("button", { name: "Review Order", exact: true }).click();

      const actions = page.locator('[data-slot="customer-checkout-actions"]');
      const content = page.locator('[data-slot="customer-checkout-content"]');
      const card = content.locator('[data-slot="card"]').first();
      await expect(header).toHaveCSS("position", "fixed");
      await expect.poll(async () => (await header.boundingBox())!.y).toBe(0);
      await expect(actions.getByRole("button", { name: "Back to cart", exact: true })).toBeInViewport();
      await expect(content.getByRole("button", { name: /Back/ })).toHaveCount(0);
      await expect(page.locator('[data-slot="checkout-access-divider"]')).toContainText("or");
      await expect.poll(() => actions.evaluate((element) => getComputedStyle(element).position)).toBe("fixed");
      const contentBox = (await content.boundingBox())!;
      const cardBox = (await card.boundingBox())!;
      expect(Math.abs(cardBox.y - contentBox.y)).toBeLessThan(2);
      await expect.poll(async () => {
        const headerBox = (await header.boundingBox())!;
        return (await card.boundingBox())!.y - headerBox.y - headerBox.height;
      }).toBe(16);
      expect(Math.abs(cardBox.height - contentBox.height)).toBeLessThan(2);
      const options = page.locator('[data-slot="checkout-access-options"]');
      const optionsBox = (await options.boundingBox())!;
      expect(Math.abs((optionsBox.y + optionsBox.height / 2) - (cardBox.y + cardBox.height / 2))).toBeLessThan(3);
      const signIn = page.getByRole("button", { name: "Sign in", exact: true });
      const color = await signIn.evaluate((element) => {
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d")!;
        context.fillStyle = getComputedStyle(element).backgroundColor;
        context.fillRect(0, 0, 1, 1);
        return [...context.getImageData(0, 0, 1, 1).data];
      });
      expect(color[1]).toBeGreaterThan(color[0] + 40);
      expect(color[2]).toBeGreaterThan(color[0] + 40);
      await expect.poll(async () => {
        const box = (await actions.boundingBox())!;
        return Math.abs(box.y + box.height - viewport.height);
      }).toBeLessThan(2);
      if (viewport.height >= 740) {
        expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(1);
      }
      await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
      await expect.poll(async () => {
        const cardBox = (await card.boundingBox())!;
        return (await actions.boundingBox())!.y - cardBox.y - cardBox.height;
      }).toBe(16);
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await page.screenshot({ path: test.info().outputPath("access-full-height.png"), fullPage: true });

      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.getByRole("button", { name: "Email me a code", exact: true }).scrollIntoViewIfNeeded();
      await expect(actions).toBeInViewport();
      await expect(header).toBeInViewport();
      await expect.poll(async () => (await header.boundingBox())!.y).toBe(0);
      await expect(content.getByRole("button", { name: /Back/ })).toHaveCount(0);
      await page.screenshot({ path: test.info().outputPath("sign-in.png"), fullPage: true });
      await page.getByRole("button", { name: "Guest checkout", exact: true }).click();
      await expect.poll(async () => {
        const headerBox = (await header.boundingBox())!;
        return (await card.boundingBox())!.y - headerBox.y - headerBox.height;
      }).toBe(16);
      await expect(content.getByRole("button", { name: /Back/ })).toHaveCount(0);
      await expect(actions.getByRole("button", { name: "Back to checkout", exact: true })).toBeInViewport();
      await expect(actions.getByRole("button", { name: "Proceed to Payment", exact: true })).toBeInViewport();
      const labelGaps = await page.locator('[data-slot="order-review-fields"] fieldset').evaluateAll((fieldsets) =>
        fieldsets.slice(0, 2).map((fieldset) => {
          const label = fieldset.querySelector("legend")!.getBoundingClientRect();
          const controls = fieldset.querySelector("div")!.getBoundingClientRect();
          return controls.top - label.bottom;
        }),
      );
      expect(labelGaps).toEqual([8, 8]);
      await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
      const summary = await page.locator('[data-slot="order-review-summary"]').boundingBox();
      const privacy = await page.getByText(/See how the restaurant and Foodie/).boundingBox();
      const footer = (await actions.boundingBox())!;
      await expect.poll(async () => (await header.boundingBox())!.y).toBe(0);
      await header.getByRole("button", { name: "Menu", exact: true }).click();
      await expect(page.getByRole("menu")).toBeVisible();
      await page.keyboard.press("Escape");
      expect(summary!.y + summary!.height).toBeLessThanOrEqual(footer.y);
      expect(privacy!.y + privacy!.height).toBeLessThan(footer.y);
      await expect.poll(async () => {
        const cardBox = (await card.boundingBox())!;
        return (await actions.boundingBox())!.y - cardBox.y - cardBox.height;
      }).toBe(16);
      for (const button of await actions.getByRole("button").all()) {
        expect(await button.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: test.info().outputPath("review-bottom-controls.png"), fullPage: true });

      await page.setViewportSize({ width: viewport.width, height: 400 });
      const email = page.getByLabel("Email address", { exact: true });
      await email.fill("guest@example.com");
      await email.scrollIntoViewIfNeeded();
      await expect(actions).toBeInViewport();
      await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
      const resizedPrivacy = (await page.getByText(/See how the restaurant and Foodie/).boundingBox())!;
      expect(resizedPrivacy.y + resizedPrivacy.height).toBeLessThan((await actions.boundingBox())!.y);
      await actions.getByRole("button", { name: "Back to checkout", exact: true }).click();
      await actions.getByRole("button", { name: "Back to cart", exact: true }).click();
      await page.getByRole("dialog", { name: "Your cart" }).getByRole("button", { name: "Close", exact: true }).click();
      await expect(header).toHaveCSS("position", "static");
      expect(errors).toEqual([]);
    });
  }
});
