// Shared helpers for the Rebuild Playbook one-click funnel.
// No npm packages needed: this talks to the Stripe and Kit APIs with fetch,
// so nothing changes in package.json.

import crypto from "node:crypto";

const env = (name) => {
  const value = (process.env[name] || "").trim();
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
};

export const config = {
  siteUrl: () => env("SITE_URL").replace(/\/$/, ""),
  playbookPriceId: () => env("PLAYBOOK_PRICE_ID"),
  bbbPriceId: () => env("BBB_PRICE_ID"),
};

// ---------- Stripe ----------

// Turns {a: {b: 1}, c: [x, y]} into Stripe's form encoding: a[b]=1&c[0]=x&c[1]=y
function encodeForm(params, prefix = "", out = new URLSearchParams()) {
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value === undefined || value === null) continue;
    const name = prefix ? `${prefix}[${key}]` : key;
    if (Array.isArray(value)) {
      value.forEach((item, i) => {
        if (item !== null && typeof item === "object") encodeForm(item, `${name}[${i}]`, out);
        else out.append(`${name}[${i}]`, String(item));
      });
    } else if (typeof value === "object") {
      encodeForm(value, name, out);
    } else {
      out.append(name, String(value));
    }
  }
  return out;
}

export async function stripe(method, path, params, { idempotencyKey } = {}) {
  const headers = {
    Authorization: `Bearer ${env("STRIPE_SECRET_KEY")}`,
    "Content-Type": "application/x-www-form-urlencoded",
    // Pin the API version so an older account default can't change how requests are read.
    "Stripe-Version": "2024-06-20",
  };
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;

  let url = `https://api.stripe.com/v1${path}`;
  let body;
  if (method === "GET") {
    const qs = encodeForm(params).toString();
    if (qs) url += `?${qs}`;
  } else {
    body = encodeForm(params).toString();
  }

  const res = await fetch(url, { method, headers, body });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Stripe error ${res.status}`);
    err.stripe = data?.error || {};
    err.status = res.status;
    throw err;
  }
  return data;
}

// Checks the Stripe-Signature header on a webhook, without the stripe package.
export function verifyStripeSignature(rawBody, header, secret, toleranceSeconds = 300) {
  if (!header) return false;
  const parts = Object.fromEntries(
    header.split(",").map((kv) => {
      const i = kv.indexOf("=");
      return [kv.slice(0, i), kv.slice(i + 1)];
    })
  );
  const timestamp = Number(parts.t);
  if (!timestamp || Math.abs(Date.now() / 1000 - timestamp) > toleranceSeconds) return false;

  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`, "utf8")
    .digest("hex");

  const signatures = header
    .split(",")
    .filter((kv) => kv.startsWith("v1="))
    .map((kv) => kv.slice(3));

  return signatures.some((sig) => {
    const a = Buffer.from(sig, "hex");
    const b = Buffer.from(expected, "hex");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
}

// ---------- Kit (v4 API) ----------

async function kit(path, payload) {
  const res = await fetch(`https://api.kit.com/v4${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Kit-Api-Key": env("KIT_API_KEY"),
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Kit ${path} failed (${res.status}): ${text.slice(0, 300)}`);
  }
  return res.json().catch(() => ({}));
}

// Adds the buyer to Kit (or finds them), tags them and starts their sequence.
export async function addBuyerToKit({ email, firstName, tagId, sequenceId }) {
  if (!email) return;
  await kit("/subscribers", { email_address: email, first_name: firstName || undefined });
  if (tagId) await kit(`/tags/${tagId}/subscribers`, { email_address: email });
  if (sequenceId) await kit(`/sequences/${sequenceId}/subscribers`, { email_address: email });
}

// A short reason that is safe to show on the page: never a key, only which
// setting is missing or which kind of error Stripe gave.
export function safeReason(err) {
  if (err?.message?.startsWith("Missing environment variable")) return err.message;
  const e = err?.stripe || {};
  if (e.type || e.code) {
    // Stripe's message never holds a full key; mask anything key-shaped anyway.
    const msg = (e.message || "").replace(/\b(sk|rk|pk|whsec)_[A-Za-z0-9_]+/g, "[key]").slice(0, 200);
    return [e.type, e.code, e.param, msg].filter(Boolean).join(" / ");
  }
  return err?.name || "unknown";
}

export const json = (status, data) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
