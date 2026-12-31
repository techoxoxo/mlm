import crypto from "crypto";

const RAZ_API_URL = "https://razcryptogateway.com";

export type RazPaymentStatus = "pending" | "completed" | "expired" | "success";

export type CreatePaymentResponse = {
  payment_id: string;
  checkout_page: string;
  amount: number;
  status: RazPaymentStatus;
};

export type CreatePayoutResponse = {
  trackId: string;
  amount: number;
  status: string;
  txID: string | null;
};

function isMockMode(): boolean {
  if (process.env.NODE_ENV === "test") return true;
  if (process.env.PAYMENT_GATEWAY_MODE === "mock") return true;
  // Never fall back to mock silently in production: a missing key would otherwise make the
  // webhook accept the public signature "mock_ipn_sig" and credit packages for free.
  if (process.env.NODE_ENV === "production") return false;
  return !process.env.RAZ_PUBLIC_KEY;
}

/**
 * Verify a RazCrypto webhook (Standard Webhooks): HMAC-SHA256 over `${id}.${timestamp}.${rawBody}`,
 * keyed with the base64 part of the `whsec_…` signing secret. The header may carry several `v1,<sig>`
 * entries while a secret is being rolled; any one match is enough.
 */
export function verifyWebhookSignature(
  rawBody: string,
  headers: { id?: string | null; timestamp?: string | null; signature?: string | null; legacy?: string | null }
): boolean {
  if (isMockMode()) {
    return headers.legacy === "mock_ipn_sig";
  }

  const secret = process.env.RAZ_WEBHOOK_SECRET;
  if (!secret || !secret.startsWith("whsec_")) {
    console.error("verifyWebhookSignature: RAZ_WEBHOOK_SECRET must be the whsec_… signing secret of your RazCrypto API app");
    return false;
  }
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature) return false;
  // reject replays older than 5 minutes
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;

  try {
    const key = Buffer.from(secret.slice("whsec_".length), "base64");
    const expected = crypto.createHmac("sha256", key).update(`${id}.${timestamp}.${rawBody}`).digest();
    return signature.split(" ").some((part) => {
      const [version, b64] = part.split(",");
      if (version !== "v1" || !b64) return false;
      const got = Buffer.from(b64, "base64");
      return got.length === expected.length && crypto.timingSafeEqual(got, expected);
    });
  } catch (e) {
    console.error("verifyWebhookSignature failed:", e);
    return false;
  }
}

/** The new API authenticates with the secret key of an API app (sk_live_… or sk_test_…). */
function secretKey(): string {
  const key = process.env.RAZ_SECRET_KEY;
  if (!key || !/^sk_(live|test)_/.test(key)) {
    throw new Error(
      "RazCrypto is not configured for its new API: create an API app in the RazCrypto dashboard and set RAZ_SECRET_KEY=sk_live_… and RAZ_WEBHOOK_SECRET=whsec_… (the old rz_… keys no longer work)"
    );
  }
  return key;
}

export async function createInvoice(
  orderId: string,
  amountUsd: number,
  opts: { successUrl: string; cancelUrl: string }
): Promise<CreatePaymentResponse> {
  if (isMockMode()) {
    const invId = `mock_raz_${crypto.randomUUID().slice(0, 8)}`;
    return {
      payment_id: invId,
      checkout_page: `${process.env.NEXT_PUBLIC_APP_URL}/dashboard?mock_invoice=true&invoice_id=${invId}&amount=${amountUsd}&order_id=${encodeURIComponent(orderId)}`,
      amount: amountUsd,
      status: "pending",
    };
  }

  const apiKey = secretKey();
  const https = (u: string) => (u.startsWith("https://") ? u : undefined); // the gateway only accepts https return links

  const res = await fetch(`${RAZ_API_URL}/v1/payments`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Accept": "application/json",
      "Authorization": `Bearer ${apiKey}`,
      "Idempotency-Key": orderId,
    },
    body: JSON.stringify({
      amount: amountUsd.toFixed(4),
      currency: "USDT",
      chain: "bsc",
      coin: "USDT",
      reference_id: orderId.slice(0, 64),
      description: "Revolution Group package",
      metadata: { orderId },
      expires_in: 3600,
      redirect_url: https(opts.successUrl),
      cancel_url: https(opts.cancelUrl),
    }),
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`RazCrypto createInvoice failed (${res.status}): ${errorText}`);
  }

  const data = await res.json();
  if (!data.id || !data.checkout_url) {
    throw new Error(`RazCrypto API error: unexpected response while creating a payment`);
  }

  return {
    payment_id: data.id,
    checkout_page: data.checkout_url,
    amount: Number(data.quote?.amount ?? data.amount),
    status: "pending",
  };
}

export async function getPaymentStatus(
  paymentId: string
): Promise<{ status: RazPaymentStatus; actually_paid?: number; orderId?: string; paidUsdt?: number }> {
  if (isMockMode()) {
    return { status: "completed", actually_paid: 50 };
  }

  const res = await fetch(`${RAZ_API_URL}/v1/payments/${encodeURIComponent(paymentId)}`, {
    method: "GET",
    headers: { "Accept": "application/json", "Authorization": `Bearer ${secretKey()}` },
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`RazCrypto getPaymentStatus failed (${res.status}): ${errorText}`);
  }

  const data = await res.json();
  return {
    status: mapPaymentStatus(data.status),
    actually_paid: Number(data.amount_received ?? 0),
    orderId: data.metadata?.orderId || data.reference_id,
    paidUsdt: Number(data.amount_received ?? 0),
  };
}

/** The gateway's statuses mapped onto the ones the rest of the app already understands. */
export function mapPaymentStatus(status: string | undefined): RazPaymentStatus {
  switch (status) {
    case "paid":
    case "completed":
    case "success":
      return "completed";
    case "expired":
    case "cancelled":
      return "expired";
    default:
      return "pending"; // pending, confirming, underpaid: not finished, nothing is credited
  }
}

/**
 * RazCrypto is 100% non-custodial and settles directly to your own wallet address.
 * They do not hold your balance or offer a payout API. Withdrawals/royalty payouts
 * are handled as a mock execution here, allowing the admin to approve and send payouts
 * directly from their personal wallet.
 */
export async function createPayout(
  address: string,
  amountUsdt: number
): Promise<CreatePayoutResponse> {
  return {
    trackId: `oxa_payout_${crypto.randomUUID().slice(0, 8)}`,
    amount: amountUsdt,
    status: "Paid",
    txID: `mock_tx_${crypto.randomUUID().slice(0, 16).toLowerCase()}`,
  };
}
