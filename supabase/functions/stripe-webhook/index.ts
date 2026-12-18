import { getServiceClient } from "../_shared/supabase.ts";

/**
 * Webhook Stripe: checkout.session.completed → ordine pagato + fulfill_paid_order.
 * Configura l’endpoint in Stripe Dashboard con STRIPE_WEBHOOK_SECRET.
 */
Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("method_not_allowed", { status: 405 });
  }

  const stripeKey = Deno.env.get("STRIPE_SECRET_KEY")?.trim() ?? "";
  const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET")?.trim() ?? "";
  if (!stripeKey) {
    return new Response("stripe_not_configured", { status: 503 });
  }

  const body = await req.text();
  const signature = req.headers.get("stripe-signature") ?? "";

  let event: {
    id: string;
    type: string;
    data: { object: Record<string, unknown> };
  };

  try {
    if (webhookSecret) {
      event = await verifyStripeSignature(body, signature, webhookSecret);
    } else {
      // Senza secret (solo staging): parse grezzo — non usare in produzione senza secret.
      event = JSON.parse(body);
    }
  } catch (error) {
    return new Response(
      `invalid_signature: ${error instanceof Error ? error.message : String(error)}`,
      { status: 400 },
    );
  }

  if (event.type !== "checkout.session.completed") {
    return json({ received: true, ignored: event.type });
  }

  const session = event.data.object;
  const orderId =
    String((session.metadata as Record<string, string> | undefined)?.order_id ?? "") ||
    String(session.client_reference_id ?? "");
  if (!orderId) {
    return json({ error: "missing_order_id" }, 400);
  }

  const service = getServiceClient();
  const { data: order } = await service.from("orders").select("*").eq("id", orderId).maybeSingle();
  if (!order) return json({ error: "order_not_found" }, 404);

  if (order.status === "paid" && order.fulfilled_at) {
    return json({ orderId, status: "paid", alreadyFulfilled: true });
  }

  const eventId = event.id;
  const { error: eventError } = await service.from("payment_events").insert({
    provider: "stripe",
    event_id: eventId,
    event_type: event.type,
    order_id: orderId,
    payload: session,
  });
  if (eventError && eventError.code !== "23505") {
    return json({ error: "event_log_failed", detail: eventError.message }, 500);
  }

  await service
    .from("payments")
    .update({
      status: "succeeded",
      provider_payment_id: String(session.id ?? eventId),
      raw: session,
    })
    .eq("order_id", orderId)
    .eq("provider", "stripe");

  await service.from("orders").update({ status: "paid" }).eq("id", orderId);

  const { data: fulfilled, error: fulfillError } = await service.rpc("fulfill_paid_order", {
    p_order_id: orderId,
  });
  if (fulfillError) {
    return json({ error: "fulfill_failed", detail: fulfillError.message }, 500);
  }

  return json({
    orderId,
    status: "paid",
    fulfilledAt: fulfilled?.fulfilled_at ?? null,
  });
});

async function verifyStripeSignature(
  payload: string,
  header: string,
  secret: string,
): Promise<{
  id: string;
  type: string;
  data: { object: Record<string, unknown> };
}> {
  // Minimal Stripe signature check (v1).
  const parts = Object.fromEntries(
    header.split(",").map((piece) => {
      const [k, v] = piece.split("=");
      return [k.trim(), v];
    }),
  );
  const timestamp = parts.t;
  const signature = parts.v1;
  if (!timestamp || !signature) throw new Error("bad_header");

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signed = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`${timestamp}.${payload}`),
  );
  const expected = [...new Uint8Array(signed)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  if (expected !== signature) {
    // Stripe may send multiple v1; compare carefully
    const candidates = header
      .split(",")
      .filter((p) => p.trim().startsWith("v1="))
      .map((p) => p.trim().slice(3));
    if (!candidates.includes(expected)) throw new Error("mismatch");
  }

  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (age > 60 * 5) throw new Error("timestamp_expired");

  return JSON.parse(payload);
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
