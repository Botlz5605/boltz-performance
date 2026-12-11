// Gives the thank-you page the Playbook download link, only for a paid Playbook checkout.
// The thank-you page calls /.netlify/functions/playbook-download?session_id=cs_...
// The same link goes out in the day 0 Kit email.

import { stripe, json } from "../lib/stripe-kit.mjs";

const DOWNLOAD_PATH = "/playbook/files-73ffa8b14ebb/The-Rebuild-Playbook.pdf";

export default async (req) => {
  const sessionId = new URL(req.url).searchParams.get("session_id") || "";
  if (!/^cs_(live|test)_[A-Za-z0-9]+$/.test(sessionId)) {
    return json(400, { ok: false, error: "Missing or invalid session" });
  }
  try {
    const session = await stripe("GET", `/checkout/sessions/${sessionId}`);
    if (session.payment_status !== "paid" || session.metadata?.product !== "rebuild-playbook") {
      return json(403, { ok: false, error: "No Playbook order found" });
    }
    return json(200, { ok: true, url: DOWNLOAD_PATH });
  } catch (err) {
    console.error("playbook-download: session lookup failed:", err.message);
    return json(400, { ok: false, error: "We couldn't find your order" });
  }
};
