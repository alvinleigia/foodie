import { redirect } from "next/navigation";

import { CustomerOrderPage } from "@/components/order/CustomerOrderPage";
import { CustomerOrderUnavailable } from "@/components/order/CustomerOrderUnavailable";
import { RestaurantWorkingHoursWatcher } from "@/components/order/RestaurantWorkingHoursWatcher";
import { RestaurantPicker } from "@/components/order/RestaurantPicker";
import { AppShell } from "@/components/shared/AppShell";
import { isCurrentRequestPlatformAdministrationDomain } from "@/lib/domain-session";
import { getCustomerRestaurantIdentity } from "@/lib/menu";
import { getPublicOrderRouteContext } from "@/lib/public-order-route-context";
import { getStaffRestaurantOrderHref } from "@/lib/staff-restaurant-navigation";
import { getCurrentStaffRestaurantAccess } from "@/lib/tenant-context";
import { getRestaurantClosedMessage } from "@/lib/working-hours";

export default async function OrderPage(props: PageProps<"/order">) {
  if (await isCurrentRequestPlatformAdministrationDomain()) {
    const staffAccess = await getCurrentStaffRestaurantAccess().catch(() => null);

    if (staffAccess) {
      redirect(getStaffRestaurantOrderHref(staffAccess.restaurant.slug));
    }
  }

  const searchParams = await props.searchParams;
  const qrValue = searchParams.qr;
  const routeValue = searchParams.route;
  const orderingPointQrSlug = typeof qrValue === "string" ? qrValue : undefined;
  const routeSlug = typeof routeValue === "string" ? routeValue : undefined;
  const {
    customer,
    customerAuthProviders,
    chargeSettings,
    checkoutPolicies,
    customerCheckoutEnabled,
    customerOrderingEnabled,
    customerOrderingOpen,
    hasTenantContext,
    restaurantChoices,
    restaurantWorkingHours,
    stripePaymentsEnabled,
    tenantContext,
    unavailableReason,
    user,
  } = await getPublicOrderRouteContext({ orderingPointQrSlug, routeSlug });
  const restaurant = !user && tenantContext && customerOrderingEnabled
    ? await getCustomerRestaurantIdentity(tenantContext)
    : null;
  const closedMessage = !customerOrderingOpen && restaurantWorkingHours
    ? getRestaurantClosedMessage(restaurantWorkingHours)
    : null;

  return (
    <AppShell
      topSpacing="compact"
      variant={user ? "dark" : "customer"}
      className="has-[[data-slot=customer-checkout-layout]]:min-h-dvh has-[[data-slot=customer-checkout-layout]]:pb-0"
      contentClassName="max-w-6xl space-y-6 pb-8 has-[[data-slot=customer-checkout-layout]]:pb-0"
    >
      {!user && restaurantWorkingHours ? (
        <RestaurantWorkingHoursWatcher workingHours={restaurantWorkingHours} orderingOpen={customerOrderingOpen} closedMessage={closedMessage} />
      ) : null}
      {hasTenantContext &&
      customerCheckoutEnabled &&
      customerOrderingEnabled ? (
        <CustomerOrderPage
          customerOrderingOpen={customerOrderingOpen}
          closedMessage={closedMessage}
          customer={customer}
          customerAuthProviders={customerAuthProviders}
          chargeSettings={chargeSettings}
          checkoutPolicies={checkoutPolicies}
          orderingPointQrSlug={orderingPointQrSlug}
          restaurant={restaurant}
          routeSlug={routeSlug}
          stripePaymentsEnabled={stripePaymentsEnabled}
          user={user}
        />
      ) : restaurantChoices.length ? (
        <RestaurantPicker restaurants={restaurantChoices} />
      ) : (
        <CustomerOrderUnavailable reason={unavailableReason} user={user} />
      )}
    </AppShell>
  );
}
