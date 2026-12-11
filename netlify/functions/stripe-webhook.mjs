// Stripe webhook: puts buyers into Kit.
// Stripe endpoint URL: https://coachboltz.com/.netlify/functions/stripe-webhook
// Events to send: checkout.session.completed, payment_intent.succeeded
//
// Playbook buyer  -> tag "Bought: Rebuild Playbook" + "Rebuild Playbook buyers" sequence
// Built By Boltz  -> tag "Bought: Built By Boltz"   + "Built By Boltz buyers" sequence

import { stripe, verifyStripeSignature, addBuyerToKit, json } from "../lib/stripe-kit.mjs";

export default async (req) => {
  const rawBody = await req.text();
  const ok = verifyStripeSignature(
    rawBody,
    req.headers.get("stripe-signature"),
    process.env.STRIPE_WEBHOOK_SECRET || ""
  );
  if (!ok) return json(400, { error: "Bad signature" });

  const event = JSON.parse(rawBody);
  const obj = event.data?.object || {};

  try {
    if (event.type === "checkout.session.completed" && obj.metadata?.product === "rebuild-playbook") {
      if (obj.payment_status !== "paid") return json(200, { skipped: "not paid" });
      await addBuyerToKit({
        email: obj.customer_details?.email,
        firstName: (obj.customer_details?.name || "").split(" ")[0],
        tagId: process.env.KIT_TAG_PLAYBOOK,
        sequenceId: process.env.KIT_SEQ_PLAYBOOK,
      });
    }

    if (event.type === "payment_intent.succeeded" && obj.metadata?.product === "built-by-boltz") {
      let email = obj.receipt_email;
      let name = "";
      if (obj.customer) {
        const customer = await stripe("GET", `/customers/${obj.customer}`);
        email = email || customer.email;
        name = customer.name || "";
      }
      await addBuyerToKit({
        email,
        firstName: name.split(" ")[0],
        tagId: process.env.KIT_TAG_BBB,
        sequenceId: process.env.KIT_SEQ_BBB,
      });
    }
  } catch (err) {
    // A 500 makes Stripe retry the event later.
    console.error("stripe-webhook failed:", err.message);
    return json(500, { error: "Retry later" });
  }

  return json(200, { received: true });
};
