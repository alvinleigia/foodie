import { OrderForm } from "@/components/order/OrderForm";
import { CustomerOrderPage } from "@/components/order/CustomerOrderPage";
import { getDefaultCheckoutPolicy } from "@/lib/checkout-policy";
import { AppHeader } from "@/components/shared/AppHeader";
import { AppShell } from "@/components/shared/AppShell";
import type { CountryCode } from "libphonenumber-js";

export default function CheckoutStepsPreview({ mode = "guest", signedIn = false, countryCode = "GB" }: { mode?: string; signedIn?: boolean; countryCode?: CountryCode }) {
  const Preview = mode === "staff" ? OrderForm : CustomerOrderPage;
  const policies = (["DINE_IN", "PICKUP", "DELIVERY"] as const).map((type) => ({
    ...getDefaultCheckoutPolicy(type),
    ...(mode === "restricted" ? { guestCheckoutEnabled: type === "DELIVERY", accountCheckoutEnabled: type !== "DELIVERY" } : {}),
    ...(mode === "pay-later" ? { guestCheckoutEnabled: false, onlinePaymentEnabled: false, defaultPaymentTiming: "PAY_LATER" as const } : {}),
  }));
  return (
    <AppShell
      topSpacing="compact"
      variant="customer"
      className="has-[[data-slot=customer-checkout-layout]]:min-h-dvh has-[[data-slot=customer-checkout-layout]]:pb-0"
      contentClassName="max-w-6xl space-y-6 pb-8 has-[[data-slot=customer-checkout-layout]]:pb-0"
    >
        {mode === "staff" ? <AppHeader tone="customer" customerMenu={{ orderHref: "/order", ordersHref: "/order/status", privacyHref: "/privacy" }} /> : null}
        <Preview
          customer={signedIn || mode === "account" || mode === "missing" || mode === "pay-later" ? {
            name: mode === "missing" ? "" : "Demo Customer", email: "demo@example.com", phone: null,
          } : null}
          customerAuthProviders={{ email: true, phone: true, google: true, apple: false, facebook: false }}
          chargeSettings={{ serviceChargeEnabled: false, serviceChargeRateBps: 0, serviceChargeDineIn: true,
            serviceChargePickup: false, serviceChargeDelivery: false, tipsEnabled: false, tipPresetsBps: [] }}
          checkoutPolicies={policies}
          stripePaymentsEnabled={mode !== "pay-later"}
          {...(mode === "staff" ? { isStaffOrder: true } : {})}
          orderingPointQrSlug="qa-checkout"
          restaurant={{ name: "Test Restaurant", logoUrl: null, featuredImageUrl: null, orderingPointLabel: "London" }}
          initialMenuData={{
            countryCode, currency: "GBP",
            taxPricing: { pricingMode: "INCLUSIVE", taxRateBps: 0, taxesByMenuItemId: {}, taxOverridesByFulfilmentType: {} },
            categories: Array.from({ length: 7 }, (_, index) => ({
              id: `category-${index}`, organizationId: "qa", slug: `category-${index}`, name: `Category ${index + 1}`,
              description: null, sortOrder: index, isActive: true,
              items: [{ id: `item-${index}`, organizationId: "qa", categoryId: `category-${index}`, slug: `item-${index}`,
                name: `Test item ${index + 1}`, description: null, price: "5.00", imageUrl: null,
                sortOrder: 0, isActive: true, isSoldOut: false,
              }, ...(index === 0 ? [{
                id: "burger", organizationId: "qa", categoryId: "category-0", slug: "burger", name: "Test Burger",
                description: null, price: "6.00", imageUrl: null, sortOrder: 1, isActive: true, isSoldOut: false,
                modifierGroups: [{ id: "sauce", organizationId: "qa", slug: "sauce", name: "Sauce", description: null,
                  selectionType: "MULTIPLE" as const, isRequired: false, minSelections: 0, maxSelections: 2, sortOrder: 0, isActive: true,
                  options: [{ id: "bbq", groupId: "sauce", slug: "bbq", name: "BBQ", priceDelta: "0.50", sortOrder: 0, isActive: true, isSoldOut: false }],
                }],
              }] : [])],
            })),
          }}
        />
    </AppShell>
  );
}
