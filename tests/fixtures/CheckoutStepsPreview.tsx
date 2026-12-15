import { CustomerOrderPage } from "@/components/order/CustomerOrderPage";
import { getDefaultCheckoutPolicy } from "@/lib/checkout-policy";
import { AppShell } from "@/components/shared/AppShell";
import type { CountryCode } from "libphonenumber-js";

export default function CheckoutStepsPreview({ mode = "guest", signedIn = false, countryCode = "GB", organizationId = "qa", orderingPointQrSlug = "qa-checkout", staffUserId = "qa-staff-one", openOrderId, menuVariant }: { mode?: string; signedIn?: boolean; countryCode?: CountryCode; organizationId?: string; orderingPointQrSlug?: string; staffUserId?: string; openOrderId?: string; menuVariant?: string }) {
  const menuMode = menuVariant ?? mode;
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
        <CustomerOrderPage
          customer={signedIn || mode === "account" || mode === "missing" || mode === "pay-later" ? {
            name: mode === "missing" ? "" : "Demo Customer", email: "demo@example.com", phone: null,
          } : null}
          customerAuthProviders={{ email: true, phone: true, google: true, apple: false, facebook: false }}
          chargeSettings={{ serviceChargeEnabled: false, serviceChargeRateBps: 0, serviceChargeDineIn: true,
            serviceChargePickup: false, serviceChargeDelivery: false, tipsEnabled: false, tipPresetsBps: [] }}
          checkoutPolicies={policies}
          stripePaymentsEnabled={mode !== "pay-later"}
          user={mode === "staff" ? { id: staffUserId, name: "QA Staff", permissions: ["orders.create"], role: "ORDER_OPERATOR" } : null}
          staffRestaurant={mode === "staff" ? { id: organizationId, name: "Test Restaurant", slug: "qa-restaurant" } : undefined}
          openDineInOrder={mode === "staff" && openOrderId ? { id: openOrderId, orderNo: 42, customerName: "Table 42" } : null}
          orderingPointQrSlug={orderingPointQrSlug}
          restaurant={{ name: "Test Restaurant", logoUrl: null, featuredImageUrl: null, orderingPointLabel: "London" }}
          initialMenuData={menuMode === "remote-menu" ? undefined : {
            countryCode, currency: "GBP",
            taxPricing: { pricingMode: "INCLUSIVE", taxRateBps: 0, taxesByMenuItemId: {}, taxOverridesByFulfilmentType: {} },
            categories: Array.from({ length: 7 }, (_, index) => ({
              id: `category-${index}`, organizationId, slug: `category-${index}`, name: `Category ${index + 1}`,
              description: null, sortOrder: index, isActive: true,
              items: [{ id: `item-${index}`, organizationId, categoryId: `category-${index}`, slug: `item-${index}`,
                name: `Test item ${index + 1}`, description: null, price: menuMode === "updated-menu" ? "7.00" : "5.00", imageUrl: null,
                sortOrder: 0, isActive: true, isSoldOut: menuMode === "unavailable-menu" && index === 6,
                ...(menuMode === "updated-menu" && index === 6 ? { inventoryStatus: "ok" as const, inventoryQuantity: "2" } : {}),
              }, ...(index === 0 ? [{
                id: "burger", organizationId, categoryId: "category-0", slug: "burger", name: "Test Burger",
                description: null, price: menuMode === "updated-menu" ? "8.00" : "6.00", imageUrl: null, sortOrder: 1, isActive: true, isSoldOut: false,
                modifierGroups: [{ id: "sauce", organizationId, slug: "sauce", name: "Sauce", description: null,
                  selectionType: "MULTIPLE" as const, isRequired: false, minSelections: 0, maxSelections: 2, sortOrder: 0, isActive: true,
                  options: [{ id: "bbq", groupId: "sauce", slug: "bbq", name: "BBQ", priceDelta: menuMode === "updated-menu" ? "1.00" : "0.50", sortOrder: 0, isActive: true, isSoldOut: menuMode === "unavailable-menu" }],
                }],
              }] : [])],
            })),
          }}
        />
    </AppShell>
  );
}
