import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { auth } from "@/auth";
import { getDb } from "@/db";
import { orders } from "@/db/schema";
import { withPublicCustomerContext } from "@/lib/customer-navigation";
import { canAccessCustomerPayment, getCustomerPaymentState } from "@/lib/customer-payment-policy";
import { logError } from "@/lib/logger";
import { getOrderItemsForOrders, serializeOrder } from "@/lib/orders";
import { checkRateLimit, getRequestRateLimitKey, rateLimitResponse } from "@/lib/rate-limit";
import { getStripe } from "@/lib/stripe";
import { getPublicTenantContextFromRequest } from "@/lib/tenant-context";

const bodySchema = z.object({ customerToken: z.string().max(200).optional() });

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const rateLimit = await checkRateLimit({
      key: getRequestRateLimitKey(request, "public:checkout-return"), limit: 45, windowMs: 60_000,
    });
    if (!rateLimit.allowed) return rateLimitResponse(rateLimit);
    const { id } = await params;
    const parsed = bodySchema.safeParse(await request.json().catch(() => null));
    if (!z.uuid().safeParse(id).success || !parsed.success) {
      return NextResponse.json({ error: "Invalid payment request." }, { status: 400 });
    }

    const context = await getPublicTenantContextFromRequest(request);
    const [order] = await getDb().select().from(orders).where(and(
      eq(orders.id, id), eq(orders.organizationId, context.organizationId),
    )).limit(1);
    const session = await auth().catch(() => null);
    const customerId = session?.user.kind === "customer" ? session.user.id : null;
    if (!order || (context.orderingPointId && order.orderingPointId !== context.orderingPointId) ||
      !canAccessCustomerPayment(order, parsed.data.customerToken, customerId)) {
      return NextResponse.json({ error: "Payment could not be found. Use the original browser or sign in to the account that placed this order." }, { status: 404 });
    }

    // Retrieve only the original session on its original connected account. Never create another payment.
    const checkout = order.paymentStatus === "PENDING" && order.stripeCheckoutSessionId
      ? await getStripe().checkout.sessions.retrieve(order.stripeCheckoutSessionId, {},
          order.stripeConnectedAccountId ? { stripeAccount: order.stripeConnectedAccountId } : undefined)
      : null;
    const state = getCustomerPaymentState(order, checkout);
    const items = await getOrderItemsForOrders([order.id], context);
    const confirmationHref = order.stripeCheckoutSessionId
      ? withPublicCustomerContext(`/order/payment/success?session_id=${encodeURIComponent(order.stripeCheckoutSessionId)}`, {
          orderingPointQrSlug: request.nextUrl.searchParams.get("qr") ?? undefined,
          routeSlug: request.nextUrl.searchParams.get("route") ?? undefined,
        }) : null;
    return NextResponse.json({
      order: serializeOrder(order, items.get(order.id) ?? []), state,
      checkoutUrl: state === "OPEN" ? checkout?.url ?? null : null,
      confirmationHref,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    logError("customer.checkout_return.failed", error);
    return NextResponse.json({ error: "Unable to check your payment. Please try again." }, { status: 503 });
  }
}
