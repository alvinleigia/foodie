import { decimalToMinorUnits } from "@/lib/currency-money";

type PaymentOrder = {
  id: string;
  source: string;
  checkoutMode: string;
  customerToken: string;
  customerId: string | null;
  paymentStatus: string;
  status: string;
  paymentAmount: string | null;
  paymentCurrency: string | null;
  stripeCheckoutSessionId: string | null;
};

export function canAccessCustomerPayment(
  order: PaymentOrder,
  customerToken: string | undefined,
  customerId: string | null,
) {
  if (order.source !== "CUSTOMER_SELF_SERVICE") return false;
  return order.checkoutMode === "GUEST"
    ? Boolean(customerToken && customerToken === order.customerToken)
    : order.checkoutMode === "ACCOUNT" && Boolean(customerId && customerId === order.customerId);
}

export function getCustomerPaymentState(
  order: PaymentOrder,
  session: {
    id: string;
    client_reference_id: string | null;
    metadata: { [key: string]: string } | null;
    amount_total: number | null;
    currency: string | null;
    status: string | null;
    payment_status: string;
    expires_at: number;
    url: string | null;
  } | null,
  now = Date.now(),
): "OPEN" | "PAID" | "CONFIRMING" | "CLOSED" {
  if (order.paymentStatus === "PAID") return "PAID";
  if (order.paymentStatus !== "PENDING" || !session) return "CLOSED";
  if (
    session.id !== order.stripeCheckoutSessionId ||
    session.client_reference_id !== order.id || session.metadata?.orderId !== order.id ||
    !order.paymentAmount || !order.paymentCurrency ||
    session.currency?.toUpperCase() !== order.paymentCurrency.toUpperCase() ||
    session.amount_total !== decimalToMinorUnits(order.paymentAmount, order.paymentCurrency)
  ) {
    throw new Error("Checkout session does not match the order.");
  }
  if (session.status === "complete" || session.payment_status === "paid") return "CONFIRMING";
  return order.status === "PENDING" && session.status === "open" &&
    session.payment_status === "unpaid" && session.expires_at * 1000 > now && session.url
    ? "OPEN" : "CLOSED";
}
