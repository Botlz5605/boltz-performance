// One-click upsell: charges $197 for Built By Boltz to the card used for the Playbook.
// The thank-you page posts { session_id } here when the buyer presses "Yes, build my plan".
//
// Safety checks before any charge:
// - the Playbook checkout must be paid and must be a Rebuild Playbook checkout
// - the offer only works for 60 minutes after the Playbook purchase
// - an idempotency key means a double click can never charge twice
// If the bank asks for extra verification, the buyer is sent to a normal $197 checkout instead.

import { stripe, config, json } from "../lib/stripe-kit.mjs";

const OFFER_WINDOW_SECONDS = 60 * 60;

export default async (req) => {
  if (req.method !== "POST") return json(405, { ok: false, error: "Use POST" });

  let sessionId;
  try {
    ({ session_id: sessionId } = await req.json());
  } catch {
    return json(400, { ok: false, error: "Bad request" });
  }
  if (!/^cs_(live|test)_[A-Za-z0-9]+$/.test(sessionId || "")) {
    return json(400, { ok: false, error: "Missing or invalid session" });
  }

  let session;
  try {
    session = await stripe("GET", `/checkout/sessions/${sessionId}`, {
      expand: ["payment_intent"],
    });
  } catch (err) {
    console.error("upsell: session lookup failed:", err.message);
    return json(400, { ok: false, error: "We couldn't find your order" });
  }

  const tooOld = Date.now() / 1000 - session.created > OFFER_WINDOW_SECONDS;
  if (
    session.payment_status !== "paid" ||
    session.metadata?.product !== "rebuild-playbook" ||
    !session.customer ||
    !session.payment_intent?.payment_method ||
    tooOld
  ) {
    return json(400, { ok: false, error: "This offer is no longer available" });
  }

  const price = await stripe("GET", `/prices/${config.bbbPriceId()}`);
  const email = session.customer_details?.email;

  try {
    const paymentIntent = await stripe(
      "POST",
      "/payment_intents",
      {
        amount: price.unit_amount,
        currency: price.currency,
        customer: session.customer,
        payment_method: session.payment_intent.payment_method,
        off_session: true,
        confirm: true,
        automatic_payment_methods: { enabled: true, allow_redirects: "never" },
        description: "Built By Boltz",
        receipt_email: email,
        metadata: { product: "built-by-boltz", playbook_session: sessionId },
      },
      { idempotencyKey: `bbb-upsell-${sessionId}` }
    );

    if (paymentIntent.status === "succeeded") {
      // Kit tagging happens in stripe-webhook.mjs when payment_intent.succeeded arrives.
      return json(200, { ok: true });
    }
    return json(200, { ok: false, fallback: await fallbackCheckout(session) });
  } catch (err) {
    // authentication_required, card_declined and similar: send them to a normal checkout.
    console.warn("upsell: off-session charge failed:", err.stripe?.code || err.message);
    try {
      return json(200, { ok: false, fallback: await fallbackCheckout(session) });
    } catch (fallbackErr) {
      console.error("upsell: fallback checkout failed:", fallbackErr.message);
      return json(500, { ok: false, error: "Something went wrong. Please reply to your Playbook email." });
    }
  }
};

async function fallbackCheckout(playbookSession) {
  const site = config.siteUrl();
  const checkout = await stripe(
    "POST",
    "/checkout/sessions",
    {
      mode: "payment",
      customer: playbookSession.customer,
      line_items: [{ price: config.bbbPriceId(), quantity: 1 }],
      payment_intent_data: {
        metadata: { product: "built-by-boltz", playbook_session: playbookSession.id },
      },
      metadata: { product: "built-by-boltz" },
      success_url: `${site}/playbook/thanks/?session_id=${playbookSession.id}&upsell=done`,
      cancel_url: `${site}/playbook/thanks/?session_id=${playbookSession.id}`,
    },
    { idempotencyKey: `bbb-fallback-${playbookSession.id}` }
  );
  return checkout.url;
}
