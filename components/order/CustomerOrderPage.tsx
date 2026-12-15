"use client";

import { useState } from "react";
import type { CustomerAuthProviders } from "@/components/order/CustomerLoginForm";
import { CustomerCheckoutHeader } from "@/components/order/CustomerCheckoutHeader";
import { MembershipSwitcher } from "@/components/admin/MembershipSwitcher";
import {
  OrderForm,
  type OrderFormMenuData,
} from "@/components/order/OrderForm";
import { AppHeader } from "@/components/shared/AppHeader";
import {
  getCustomerLoginHref,
  getCustomerOrderHref,
  getCustomerPrivacyHref,
  withPublicCustomerContext,
} from "@/lib/customer-navigation";
import { getStaffRestaurantOrderHref } from "@/lib/staff-restaurant-navigation";
import { getStaffNavigationItemsForRestaurant } from "@/lib/staff-navigation";
import type { MembershipRole } from "@/lib/staff-auth";
import type { StaffPermission } from "@/lib/staff-permissions";
import type { RestaurantCheckoutPolicy } from "@/lib/checkout-policy";
import type { RestaurantChargeSettings } from "@/lib/restaurant-charge-settings";
import type { CustomerRestaurantIdentity } from "@/types/menu";

type CustomerOrderPageProps = {
  customerOrderingOpen?: boolean;
  closedMessage?: string | null;
  customer?: {
    email?: string | null;
    name?: string | null;
    phone?: string | null;
    phoneVerifiedAt?: string | null;
  } | null;
  customerAuthProviders: CustomerAuthProviders;
  chargeSettings: RestaurantChargeSettings;
  checkoutPolicies: RestaurantCheckoutPolicy[];
  initialMenuData?: OrderFormMenuData;
  orderingPointQrSlug?: string;
  inventoryEnabled?: boolean;
  openDineInOrder?: {
    customerName: string;
    id: string;
    orderNo: number;
  } | null;
  routeSlug?: string;
  restaurant?: CustomerRestaurantIdentity | null;
  stripePaymentsEnabled?: boolean;
  staffRestaurant?: {
    id: string;
    name: string;
    slug: string;
  };
  user?: {
    id?: string;
    name?: string | null;
    permissions: StaffPermission[];
    role: MembershipRole;
  } | null;
};

export function CustomerOrderPage({
  customerOrderingOpen = true,
  closedMessage,
  customer,
  customerAuthProviders,
  chargeSettings,
  checkoutPolicies,
  initialMenuData,
  orderingPointQrSlug,
  inventoryEnabled = true,
  openDineInOrder,
  routeSlug,
  restaurant,
  stripePaymentsEnabled = true,
  staffRestaurant,
  user,
}: CustomerOrderPageProps) {
  const [isCheckoutView, setIsCheckoutView] = useState(false);
  const customerContext = { orderingPointQrSlug, routeSlug };
  const staffOrderHref = staffRestaurant
    ? getStaffRestaurantOrderHref(staffRestaurant.slug)
    : undefined;
  const orderHref = staffOrderHref ?? getCustomerOrderHref("/order", customerContext);
  const ordersHref = getCustomerOrderHref("/order/status", customerContext);

  return (
    <div
      data-customer-storefront={user ? undefined : ""}
      className={user ? undefined : "text-stone-950"}
    >
      {user ? (
        <>
          <AppHeader
            accountContext={
              staffRestaurant ? (
                <MembershipSwitcher
                  contextName={staffRestaurant.name}
                  currentOrganizationId={staffRestaurant.id}
                  currentRole={user.role}
                  placement="account-menu"
                  redirectAfterSwitch="/order"
                />
              ) : undefined
            }
            activePath={staffOrderHref ?? "/order"}
            navigationItems={
              staffRestaurant
                ? getStaffNavigationItemsForRestaurant(staffRestaurant.slug, {
                    inventoryEnabled,
                  })
                : undefined
            }
            staffOrderHref={staffOrderHref}
            user={{ ...user, contextName: staffRestaurant?.name }}
          />
        </>
      ) : (
        <CustomerCheckoutHeader fixed={isCheckoutView}>
        <AppHeader
          activePath="/order"
          tone="customer"
          className={isCheckoutView ? "mb-0" : undefined}
          customerMenu={{
            accountHref: customer
              ? withPublicCustomerContext("/account", customerContext)
              : undefined,
            customerName: customer?.name,
            loginHref: customer
              ? undefined
              : getCustomerLoginHref({
                  ...customerContext,
                  returnTo: ordersHref,
                }),
            orderHref,
            ordersHref,
            privacyHref: getCustomerPrivacyHref(customerContext),
          }}
        />
        </CustomerCheckoutHeader>
      )}

      <OrderForm
        onCheckoutViewChange={setIsCheckoutView}
        customerOrderingOpen={customerOrderingOpen}
        closedMessage={closedMessage}
        customer={customer}
        customerAuthProviders={customerAuthProviders}
        chargeSettings={chargeSettings}
        checkoutPolicies={checkoutPolicies}
        initialMenuData={initialMenuData}
        isStaffOrder={Boolean(user)}
        openDineInOrder={openDineInOrder}
        orderingPointQrSlug={orderingPointQrSlug}
        routeSlug={routeSlug}
        restaurant={restaurant}
        stripePaymentsEnabled={stripePaymentsEnabled}
        staffRestaurantSlug={staffRestaurant?.slug}
        staffUserId={user?.id}
      />
    </div>
  );
}
