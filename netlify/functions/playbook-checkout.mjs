// Starts the $27 Rebuild Playbook checkout.
// Link the landing page's "Get the Playbook" button to /.netlify/functions/playbook-checkout
//
// The checkout saves the buyer's card for one later charge, so the thank-you page
// can add Built By Boltz in one click. The consent line under the Pay button tells them so.

import { stripe, config, safeReason } from "../lib/stripe-kit.mjs";

export default async () => {
  try {
    const site = config.siteUrl();
    const session = await stripe("POST", "/checkout/sessions", {
      mode: "payment",
      line_items: [{ price: config.playbookPriceId(), quantity: 1 }],
      customer_creation: "always",
      payment_intent_data: {
        setup_future_usage: "off_session",
        metadata: { product: "rebuild-playbook" },
      },
      metadata: { product: "rebuild-playbook" },
      custom_text: {
        submit: {
          message:
            "Your card is saved securely by Stripe so you can add Built By Boltz on the next page with one click. It is only charged again if you choose to.",
        },
      },
      success_url: `${site}/playbook/thanks/?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${site}/playbook/`,
    });

    return Response.redirect(session.url, 303);
  } catch (err) {
    console.error("playbook-checkout failed:", err.message);
    return new Response(`Checkout is not available right now. Please try again in a minute. (${safeReason(err)})`, {
      status: 500,
    });
  }
};
