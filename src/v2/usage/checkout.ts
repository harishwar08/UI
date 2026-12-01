/**
 * Buying credits from the v2 pages: the same flow as components/billing/BuyCredits — the server makes
 * a Razorpay order, Razorpay's Checkout takes the payment, the server checks it before crediting.
 */

type CheckoutStart = { key: string; orderId: string; amount: number; currency: string; name: string; description: string; prefill: Record<string, string> };
type CheckoutSuccess = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type RazorpayCheckout = { open: () => void; on: (event: "payment.failed", handler: (response: { error?: { description?: string } }) => void) => void };
type RazorpayCtor = new (options: Record<string, unknown>) => RazorpayCheckout;

const CHECKOUT_SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";
let checkoutScript: Promise<boolean> | null = null;

function razorpay(): RazorpayCtor | undefined {
  return (window as unknown as { Razorpay?: RazorpayCtor }).Razorpay;
}

/** Razorpay's Checkout script, loaded the first time someone pays; a failed load can be retried. */
function loadCheckout(): Promise<boolean> {
  if (razorpay()) return Promise.resolve(true);
  checkoutScript ??= new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = CHECKOUT_SCRIPT;
    script.async = true;
    script.onload = () => resolve(Boolean(razorpay()));
    script.onerror = () => {
      script.remove();
      checkoutScript = null;
      resolve(false);
    };
    document.body.appendChild(script);
  });
  return checkoutScript;
}

async function post(url: string, body: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { ok: res.ok, data: ((await res.json().catch(() => null)) as Record<string, unknown> | null) ?? {} };
  } catch {
    return { ok: false, data: { error: "Couldn't reach the server. Check your internet and try again." } };
  }
}

export type CheckoutResult =
  | { status: "paid"; credits: number; receiptId?: string }
  | { status: "pending"; message: string }
  | { status: "failed"; message: string }
  | { status: "closed" };

/** Pays for `rupees` of credits. Resolves once the payment is confirmed, fails, or the window is closed. */
export async function buyCredits(rupees: number): Promise<CheckoutResult> {
  const order = await post("/api/billing/orders", { rupees });
  if (!order.ok || typeof order.data.orderId !== "string") {
    return { status: "failed", message: String(order.data.error ?? "Couldn't start the payment. Try again.") };
  }
  const start = order.data as unknown as CheckoutStart;
  const Checkout = (await loadCheckout()) ? razorpay() : undefined;
  if (!Checkout) return { status: "failed", message: "Couldn't open the payment window. Check your internet and try again." };

  return new Promise((resolve) => {
    const checkout = new Checkout({
      key: start.key,
      order_id: start.orderId,
      amount: start.amount,
      currency: start.currency,
      name: start.name,
      description: start.description,
      prefill: start.prefill,
      theme: { color: "#1d4fd8" },
      modal: { ondismiss: () => resolve({ status: "closed" }), confirm_close: true },
      handler: async (success: CheckoutSuccess) => {
        const confirmed = await post("/api/billing/confirm", {
          orderId: success.razorpay_order_id,
          paymentId: success.razorpay_payment_id,
          signature: success.razorpay_signature,
        });
        if (!confirmed.ok) {
          // The webhook still credits a payment that went through; this only says it's on its way.
          resolve({ status: "pending", message: String(confirmed.data.error ?? "We couldn't confirm the payment yet. If money left your account, the credits will follow shortly.") });
          return;
        }
        resolve({
          status: "paid",
          credits: Number(confirmed.data.credits ?? 0),
          receiptId: typeof confirmed.data.id === "string" ? confirmed.data.id : undefined,
        });
      },
    });
    checkout.on("payment.failed", (response) => {
      const reason = (response.error?.description ?? "try again or use another method").replace(/\.+$/, "");
      resolve({ status: "failed", message: `The payment didn't go through: ${reason}.` });
    });
    checkout.open();
  });
}
