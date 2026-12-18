import { corsHeaders } from "../_shared/cors.ts";
import { getAnonClient, getServiceClient } from "../_shared/supabase.ts";

type PriceOption = "pack5" | "pack10" | "monthly" | "course";

const PRICE_FIELDS: Record<PriceOption, string> = {
  pack5: "price_pack5",
  pack10: "price_pack10",
  monthly: "price_monthly",
  course: "price_course",
};

const STRIPE_COLUMN: Partial<Record<PriceOption, string>> = {
  pack5: "stripe_price_id_pack4",
  pack10: "stripe_price_id_pack8",
  monthly: "stripe_price_id_monthly",
  course: "stripe_price_id",
};

/** Fallback dai Price ID esportati dal Dashboard Stripe Zoe. */
const FALLBACK_BY_AMOUNT: Record<number, string> = {
  50: "price_1UnzFI25lRHCcm9rTUpJ2n8D",
  90: "price_1UnzFI25lRHCcm9rOfD1zUkR",
  35: "price_1UnzFF25lRHCcm9rTydoxvud",
  45: "price_1UnzFG25lRHCcm9rYmHlWh1i",
  60: "price_1UnzFI25lRHCcm9rudxo66hk",
  120: "price_1UnzFE25lRHCcm9re2zFGnbX",
  180: "price_1UnzFE25lRHCcm9rQNee4gos",
};

const FALLBACK_BY_OPTION: Partial<Record<PriceOption, string>> = {
  pack5: "price_1UnzFI25lRHCcm9rTUpJ2n8D",
  pack10: "price_1UnzFI25lRHCcm9rOfD1zUkR",
  monthly: "price_1UnzFG25lRHCcm9rYmHlWh1i",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY")?.trim() ?? "";
    if (!stripeKey) {
      return json({ error: "stripe_not_configured" }, 503);
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader) return json({ error: "missing_auth" }, 401);

    const userClient = getAnonClient(authHeader);
    const {
      data: { user },
      error: userError,
    } = await userClient.auth.getUser();
    if (userError || !user) return json({ error: "unauthorized" }, 401);
    if (!user.email_confirmed_at) return json({ error: "email_not_verified" }, 403);

    const body = await req.json();
    const productId = String(body.productId ?? "").trim();
    const productSlug = String(body.productSlug ?? "").trim();
    const priceOption = String(body.priceOption ?? "") as PriceOption;
    const stripePriceIdBody = String(body.stripePriceId ?? "").trim();
    const successUrl = String(body.successUrl ?? "").trim();
    const cancelUrl = String(body.cancelUrl ?? "").trim();
    const participantRaw = String(body.participantId ?? "").trim();
    const participantId = participantRaw || null;

    if ((!productId && !productSlug) || !(priceOption in PRICE_FIELDS)) {
      return json({ error: "invalid_payload" }, 400);
    }
    if (!successUrl || !cancelUrl) {
      return json({ error: "missing_return_urls" }, 400);
    }

    const service = getServiceClient();
    const { data: profile } = await service
      .from("profiles")
      .select("id, role, member_status, email, full_name")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile || profile.role !== "member" || profile.member_status !== "approved") {
      return json({ error: "member_not_approved" }, 403);
    }

    let productQuery = service.from("products").select("*").eq("published", true);
    productQuery = productId
      ? productQuery.eq("id", productId)
      : productQuery.eq("slug", productSlug);
    const { data: product, error: productError } = await productQuery.maybeSingle();
    if (productError || !product) return json({ error: "product_not_found" }, 404);

    const priceField = PRICE_FIELDS[priceOption];
    const unitEuro = Number(product[priceField]);
    if (!Number.isFinite(unitEuro) || unitEuro <= 0) {
      return json({ error: "price_unavailable" }, 400);
    }
    const unitCents = Math.round(unitEuro * 100);

    const stripeColumn = STRIPE_COLUMN[priceOption];
    const fromProduct =
      (stripeColumn ? String(product[stripeColumn] ?? "").trim() : "") ||
      String(product.stripe_price_id ?? "").trim();
    const stripePriceId =
      stripePriceIdBody ||
      fromProduct ||
      FALLBACK_BY_AMOUNT[unitEuro] ||
      FALLBACK_BY_OPTION[priceOption] ||
      "";
    if (!stripePriceId.startsWith("price_")) {
      return json({ error: "stripe_price_missing" }, 400);
    }

    const isPack = priceOption === "pack5" || priceOption === "pack10";
    let orderParticipantId: string | null = null;
    if (isPack) {
      const { data: children } = await service
        .from("participants")
        .select("id")
        .eq("guardian_user_id", user.id);
      const childIds = (children ?? []).map((row) => row.id as string);
      if (childIds.length > 0) {
        if (!participantId || !childIds.includes(participantId)) {
          return json({ error: "participant_required" }, 400);
        }
        orderParticipantId = participantId;
      }
    }

    const { data: order, error: orderError } = await service
      .from("orders")
      .insert({
        buyer_user_id: user.id,
        beneficiary_user_id: user.id,
        status: "pending",
        currency: "eur",
        total_cents: unitCents,
      })
      .select("*")
      .single();
    if (orderError || !order) {
      return json({ error: "order_create_failed", detail: orderError?.message }, 500);
    }

    const { error: itemError } = await service.from("order_items").insert({
      order_id: order.id,
      product_id: product.id,
      price_option: priceOption,
      unit_price_cents: unitCents,
      quantity: 1,
      product_title_snapshot: product.title,
      product_kind_snapshot: product.kind,
      participant_id: orderParticipantId,
    });
    if (itemError) {
      await service.from("orders").update({ status: "cancelled" }).eq("id", order.id);
      return json({ error: "order_item_failed", detail: itemError.message }, 500);
    }

    const session = await createCheckoutSession(stripeKey, {
      stripePriceId,
      successUrl,
      cancelUrl,
      customerEmail: user.email || profile.email || undefined,
      orderId: order.id,
      productId: product.id,
      priceOption,
      userId: user.id,
    });
    if (!session.ok) {
      await service.from("orders").update({ status: "cancelled" }).eq("id", order.id);
      return json({ error: "stripe_session_failed", detail: session.error }, 502);
    }

    await service.from("payments").insert({
      order_id: order.id,
      provider: "stripe",
      status: "pending",
      amount_cents: unitCents,
      currency: "eur",
      provider_payment_id: session.id,
      raw: { checkout_session_id: session.id },
    });

    return json({
      orderId: order.id,
      url: session.url,
      sessionId: session.id,
      totalCents: unitCents,
      stripePriceId,
    });
  } catch (error) {
    return json(
      { error: "unexpected", detail: error instanceof Error ? error.message : String(error) },
      500,
    );
  }
});

async function createCheckoutSession(
  stripeKey: string,
  input: {
    stripePriceId: string;
    successUrl: string;
    cancelUrl: string;
    customerEmail?: string;
    orderId: string;
    productId: string;
    priceOption: string;
    userId: string;
  },
): Promise<{ ok: true; id: string; url: string } | { ok: false; error: string }> {
  const params = new URLSearchParams();
  params.set("mode", "payment");
  params.set("success_url", input.successUrl);
  params.set("cancel_url", input.cancelUrl);
  params.set("line_items[0][price]", input.stripePriceId);
  params.set("line_items[0][quantity]", "1");
  params.set("client_reference_id", input.orderId);
  params.set("metadata[order_id]", input.orderId);
  params.set("metadata[product_id]", input.productId);
  params.set("metadata[price_option]", input.priceOption);
  params.set("metadata[user_id]", input.userId);
  if (input.customerEmail) params.set("customer_email", input.customerEmail);

  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${stripeKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params,
  });
  const jsonBody = (await res.json().catch(() => ({}))) as {
    id?: string;
    url?: string;
    error?: { message?: string };
  };
  if (!res.ok || !jsonBody.id || !jsonBody.url) {
    return {
      ok: false,
      error: jsonBody.error?.message || `stripe_http_${res.status}`,
    };
  }
  return { ok: true, id: jsonBody.id, url: jsonBody.url };
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
