"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeftIcon, CreditCardIcon, LogInIcon, RefreshCwIcon } from "lucide-react";

import { CustomerCheckoutHeader } from "@/components/order/CustomerCheckoutHeader";
import { CustomerCheckoutLayout } from "@/components/order/CustomerCheckoutLayout";
import { AppHeader } from "@/components/shared/AppHeader";
import { ButtonLabel } from "@/components/shared/ButtonLabel";
import { SectionHeader } from "@/components/shared/SectionHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { readStoredCustomerOrders } from "@/lib/customer-orders";
import { readCustomerPaymentReturn, type CustomerPaymentReview } from "@/lib/customer-payment-return";
import {
  getCustomerLoginHref, getCustomerOrderHref, getCustomerPaymentReturnHref,
  getCustomerPrivacyHref, withPublicCustomerContext,
} from "@/lib/customer-navigation";
import { formatPrice } from "@/lib/formatters";
import { getOrderFulfilmentLabel } from "@/lib/order-fulfilment";

export function CustomerPaymentReturn({ orderId, orderingPointQrSlug, routeSlug, signedIn = false }: {
  orderId: string;
  orderingPointQrSlug?: string;
  routeSlug?: string;
  signedIn?: boolean;
}) {
  const [review, setReview] = useState<CustomerPaymentReview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [busy, setBusy] = useState(true);
  const requestId = useRef(0);
  const cancelRequests = useCallback(() => { requestId.current++; }, []);
  const context = { orderingPointQrSlug, routeSlug };
  const menuHref = getCustomerOrderHref("/order", context);
  const returnHref = getCustomerPaymentReturnHref(orderId, context);
  const loginHref = getCustomerLoginHref({ ...context, returnTo: returnHref });

  const checkPayment = useCallback(async (continueToPayment = false) => {
    const currentRequest = ++requestId.current;
    setBusy(true);
    setError(null);
    setNeedsSignIn(false);
    try {
      let customerToken = readCustomerPaymentReturn(orderId)?.customerToken;
      if (!customerToken) {
        try {
          customerToken = readStoredCustomerOrders().find((order) => order.orderId === orderId)?.customerToken;
        } catch {
          // Signed-in customers can recover through account ownership without browser storage.
        }
      }
      const response = await fetch(withPublicCustomerContext(`/api/orders/${encodeURIComponent(orderId)}/checkout`, {
        orderingPointQrSlug, routeSlug,
      }), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customerToken }), cache: "no-store",
      });
      const result = await response.json();
      if (currentRequest !== requestId.current) return;
      if (!response.ok) {
        setNeedsSignIn(response.status === 404);
        throw new Error(result.error ?? "Unable to check your payment. Please try again.");
      }
      setReview(result);
      if (continueToPayment && result.state === "OPEN" && result.checkoutUrl) {
        window.location.assign(result.checkoutUrl);
        return;
      }
    } catch (error) {
      if (currentRequest !== requestId.current) return;
      setError(error instanceof Error ? error.message : "Unable to check your payment. Please try again.");
    }
    if (currentRequest === requestId.current) setBusy(false);
  }, [orderId, orderingPointQrSlug, routeSlug]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) {
        // Consume before leaving; browser Back and refresh must not redirect to Stripe again.
        const handoff = readCustomerPaymentReturn(orderId, true)?.handoff === true;
        void checkPayment(handoff);
      }
    });
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) void checkPayment();
    }
    window.addEventListener("pageshow", onPageShow);
    return () => {
      cancelled = true;
      cancelRequests();
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [cancelRequests, checkPayment, orderId]);

  const order = review?.order;
  const title = review?.state === "PAID" ? "Payment confirmed"
    : review?.state === "CONFIRMING" ? "Confirming your payment"
      : review?.state === "CLOSED" ? "Payment is no longer available" : "Review and pay";
  const description = review?.state === "OPEN" ? "Your order is saved. Continue to secure payment when you're ready."
    : review?.state === "CONFIRMING" ? "Your payment is being confirmed. Please check again shortly; do not submit another payment."
      : review?.state === "PAID" ? "Your payment has been received."
        : review?.state === "CLOSED" ? "This payment has expired or the order is no longer awaiting payment. Return to the menu to start a new order."
          : "Checking your saved order...";

  return (
    <div data-customer-storefront className="text-stone-950">
      <CustomerCheckoutHeader fixed>
        <AppHeader tone="customer" className="mb-0" customerMenu={{
          orderHref: menuHref, privacyHref: getCustomerPrivacyHref(context),
          accountHref: signedIn ? withPublicCustomerContext("/account", context) : undefined,
          loginHref, customerName: order?.customerName,
        }} />
      </CustomerCheckoutHeader>
      <CustomerCheckoutLayout
        backAction={<Button asChild variant="outline"><Link href={menuHref}><ButtonLabel icon={ArrowLeftIcon}>Back to menu</ButtonLabel></Link></Button>}
        primaryAction={review?.state === "OPEN" ? (
          <Button disabled={busy} onClick={() => void checkPayment(true)}><ButtonLabel icon={CreditCardIcon}>{busy ? "Checking payment..." : "Continue to payment"}</ButtonLabel></Button>
        ) : review?.state === "PAID" && review.confirmationHref ? (
          <Button asChild><Link href={review.confirmationHref}>View confirmation</Link></Button>
        ) : (
          <Button variant="outline" disabled={busy} onClick={() => void checkPayment()}><ButtonLabel icon={RefreshCwIcon}>{busy ? "Checking payment..." : "Check payment status"}</ButtonLabel></Button>
        )}
      >
        <Card className="border-stone-200 bg-white shadow-none">
          <CardContent className="space-y-6 p-6">
            <SectionHeader tone="customer" eyebrow={order ? `Order #${order.orderNo}` : "Checkout"} title={title} description={description} />
            {error ? <div role="alert" aria-label="Payment error" className="space-y-3 text-sm text-rose-700">
              <p>{error}</p>
              {needsSignIn && !signedIn ? <Button asChild variant="outline"><Link href={loginHref}><ButtonLabel icon={LogInIcon}>Sign in</ButtonLabel></Link></Button> : null}
            </div> : null}
            {order ? <>
              <div className="space-y-1 text-sm">
                <p className="font-semibold">{getOrderFulfilmentLabel(order.fulfilmentType)}</p>
                <p>{order.customerName}</p>
                {order.customerEmail ? <p className="break-words">{order.customerEmail}</p> : null}
                {order.customerPhone ? <p>{order.customerPhone}</p> : null}
                {order.deliveryAddress ? <p>{[order.deliveryAddress.line1, order.deliveryAddress.line2, order.deliveryAddress.city, order.deliveryAddress.postalCode].filter(Boolean).join(", ")}</p> : null}
                {order.requestedFulfilmentAt ? <p>Scheduled: {new Date(order.requestedFulfilmentAt).toLocaleString()}</p> : null}
              </div>
              <section aria-label="Order summary" className="space-y-4">
                <h3 className="font-semibold">Order summary</h3>
                {order.items?.map((item, index) => <div key={item.id ?? index} className="border-b border-stone-100 pb-3 text-sm">
                  <p className="font-semibold">{item.drinkName} x{item.quantity}</p>
                  {item.modifiers?.map((modifier) => <p key={modifier.modifierId} className="text-stone-600">{modifier.modifierGroupName}: {modifier.modifierName} x{modifier.quantity}</p>)}
                  {item.notes ? <p className="mt-1 text-stone-600">{item.notes}</p> : null}
                </div>)}
                <div className="flex justify-between gap-4 font-semibold">
                  <span>Total</span>
                  <span>{formatPrice(order.paymentAmount, { currency: order.paymentCurrency ?? undefined, currencyDisplay: "symbol" })}</span>
                </div>
              </section>
            </> : null}
          </CardContent>
        </Card>
      </CustomerCheckoutLayout>
    </div>
  );
}
