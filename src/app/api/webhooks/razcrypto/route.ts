import { NextResponse } from "next/server";
import { verifyWebhookSignature, mapPaymentStatus } from "@/lib/razcrypto";
import type { RazPaymentStatus } from "@/lib/razcrypto";
import { enqueuePaymentCredit } from "@/lib/queue";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { publishEvent } from "@/lib/events";
import { connection } from "@/lib/redis";

export async function POST(req: Request) {
  try {
    const rawBody = await req.text();
    const isValid = verifyWebhookSignature(rawBody, {
      id: req.headers.get("webhook-id"),
      timestamp: req.headers.get("webhook-timestamp"),
      signature: req.headers.get("webhook-signature"),
      legacy: req.headers.get("x-razcrypto-signature"),
    });
    if (!isValid) {
      console.warn("RazCrypto Webhook: Invalid signature verification");
      return NextResponse.json({ error: "Invalid signature verification" }, { status: 401 });
    }

    const raw = JSON.parse(rawBody);
    // New gateway: { type: "payment.paid", data: { object: payment } }. The local mock sandbox still posts the flat shape.
    let body: { payment_id?: string; status?: string; order_id?: string; custom_data?: { orderId?: string } } = raw;
    if (typeof raw.type === "string") {
      const obj = raw.data?.object;
      if (!obj?.id) return NextResponse.json({ ok: true, ignored: raw.type });
      if (raw.type === "payment.underpaid") {
        console.warn(`RazCrypto Webhook: ${obj.id} was underpaid, not credited`);
        return NextResponse.json({ ok: true, underpaid: true });
      }
      const status = raw.type === "payment.paid" ? "paid" : raw.type === "payment.confirming" ? "confirming" : raw.type === "payment.expired" ? "expired" : raw.type === "payment.cancelled" ? "cancelled" : null;
      if (!status) return NextResponse.json({ ok: true, ignored: raw.type });
      body = { payment_id: obj.id, status, order_id: obj.metadata?.orderId || obj.reference_id };
    }

    if (body.payment_id) {
      const paymentId = String(body.payment_id);
      const paymentStatus: RazPaymentStatus = mapPaymentStatus(body.status);

      console.log(`RazCrypto Webhook: Payment ID ${paymentId} status: ${paymentStatus}`);

      // Look up the transaction to get the userId for SSE events
      const [ctx] = await db
        .select()
        .from(schema.cryptoTransactions)
        .where(eq(schema.cryptoTransactions.paymentId, paymentId))
        .limit(1);

      // Extract orderId from verified webhook payload for cross-verification
      const payloadOrderId = body.custom_data?.orderId || body.order_id || "";
      let parsedUserId: string | null = null;
      let parsedAmountPoints: number | null = null;

      const isRoiInvest = payloadOrderId.startsWith("roi:");
      const isNpPackage = payloadOrderId.startsWith("np:");
      if (payloadOrderId.startsWith("dep:") || payloadOrderId.startsWith("act:") || isRoiInvest || isNpPackage) {
        const parts = payloadOrderId.split(":");
        parsedUserId = parts[1];
        parsedAmountPoints = parseInt(parts[2], 10);
      }

      if (paymentStatus === "completed" || paymentStatus === "success") {
        // Idempotency: use Redis SET NX to prevent duplicate credit enqueuing
        // on webhook retries. Key expires after 24h as a safety net.
        const idempotencyKey = `webhook:credited:${paymentId}`;
        const wasSet = await connection.set(idempotencyKey, "1", "EX", 86400, "NX");
        if (!wasSet) {
          console.log(`RazCrypto Webhook: Duplicate webhook for ${paymentId}, skipping credit`);
          return NextResponse.json({ ok: true, duplicate: true });
        }

        // Only a payment WE created counts, and only for the member and amount we recorded.
        // The payload is checked against that record, never used to override it.
        if (!ctx) {
          console.error(`RazCrypto Webhook: ${paymentId} matches none of our invoices, ignored`);
          await connection.del(idempotencyKey).catch(() => {});
          return NextResponse.json({ ok: true, unknown_payment: true });
        }
        if (ctx.status === "completed") {
          console.log(`RazCrypto Webhook: Payment ${paymentId} already completed, skipping`);
          return NextResponse.json({ ok: true, already_completed: true });
        }
        if (parsedUserId && (ctx.userId !== parsedUserId || (parsedAmountPoints !== null && ctx.amountPoints !== parsedAmountPoints))) {
          console.error(`RazCrypto Webhook: ${paymentId} order "${payloadOrderId}" does not match our record (${ctx.userId}, ${ctx.amountPoints}), rejected`);
          await connection.del(idempotencyKey).catch(() => {});
          return NextResponse.json({ error: "Order does not match this payment" }, { status: 409 });
        }
        const targetUserId = ctx.userId;
        const targetAmountPoints = ctx.amountPoints;

        if (targetUserId && targetAmountPoints) {
          console.log(`RazCrypto Webhook: Enqueuing credit of ${targetAmountPoints} points to user ${targetUserId}`);
          try {
            await enqueuePaymentCredit(targetUserId, paymentId, targetAmountPoints, isRoiInvest ? "roi_invest" : isNpPackage ? "np_package" : undefined);
          } catch (enqueueErr) {
            // Free the key so the gateway's retry is not mistaken for a duplicate and the payment is not lost.
            await connection.del(idempotencyKey).catch(() => {});
            throw enqueueErr;
          }
        } else {
          console.error(`RazCrypto Webhook: Failed to resolve user ID or amount points for paymentId ${paymentId}`);
        }
      } else if (paymentStatus === "expired") {
        if (ctx && ctx.status === "pending") {
          await db
            .update(schema.cryptoTransactions)
            .set({ status: "expired", updatedAt: new Date() })
            .where(eq(schema.cryptoTransactions.id, ctx.id));
          await publishEvent(ctx.userId, { type: "payment_update", status: "expired" });
        }
      } else if (paymentStatus === "pending") {
        if (ctx) {
          await publishEvent(ctx.userId, { type: "payment_update", status: "confirming" });
        }
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("RazCrypto Webhook processing error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
