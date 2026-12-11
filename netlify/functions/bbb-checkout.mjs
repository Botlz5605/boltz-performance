// Starts a $197 Built By Boltz checkout for anyone who didn't take the one-click offer.
// This is the "Built By Boltz link" in chapter 10 of the Playbook:
// https://coachboltz.com/.netlify/functions/bbb-checkout
//
// The payment carries metadata product=built-by-boltz, so stripe-webhook.mjs tags the
// buyer and starts the Built By Boltz Kit sequence, the same as a one-click buyer.

import { stripe, config, safeReason } from "../lib/stripe-kit.mjs";

export default async () => {
  try {
    const site = config.siteUrl();
    const session = await stripe("POST", "/checkout/sessions", {
      mode: "payment",
      line_items: [{ price: config.bbbPriceId(), quantity: 1 }],
      customer_creation: "always",
      payment_intent_data: {
        description: "Built By Boltz",
        metadata: { product: "built-by-boltz" },
      },
      metadata: { product: "built-by-boltz" },
      success_url: `${site}/built-by-boltz/thanks/`,
      cancel_url: `${site}/built-by-boltz/`,
    });

    return Response.redirect(session.url, 303);
  } catch (err) {
    console.error("bbb-checkout failed:", err.message);
    return new Response(`Checkout is not available right now. Please try again in a minute. (${safeReason(err)})`, {
      status: 500,
    });
  }
};
