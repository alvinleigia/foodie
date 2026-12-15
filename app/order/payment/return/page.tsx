import { auth } from "@/auth";
import { CustomerPaymentReturn } from "@/components/order/CustomerPaymentReturn";
import { AppShell } from "@/components/shared/AppShell";

export default async function OrderPaymentReturnPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const session = await auth();
  return (
    <AppShell topSpacing="compact" variant="customer" className="has-[[data-slot=customer-checkout-layout]]:min-h-dvh has-[[data-slot=customer-checkout-layout]]:pb-0" contentClassName="max-w-3xl space-y-6 pb-0">
      <CustomerPaymentReturn
        orderId={typeof query.order_id === "string" ? query.order_id : ""}
        orderingPointQrSlug={typeof query.qr === "string" ? query.qr : undefined}
        routeSlug={typeof query.route === "string" ? query.route : undefined}
        signedIn={session?.user.kind === "customer"}
      />
    </AppShell>
  );
}
