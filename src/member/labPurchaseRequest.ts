/**
 * Richiesta acquisto/rinnovo laboratorio (4 / 8 / mensile) verso Team Zoe.
 * Stripe Checkout arriverà dopo: per ora salviamo renewal_requests.
 */

import { getSupabase, isSupabaseConfigured } from "../lib/supabase";

export type LabPurchaseChoice = "pack4" | "pack8" | "monthly";

export function labPurchaseLabel(choice: LabPurchaseChoice) {
  if (choice === "pack8") return "Pacchetto 8 ingressi";
  if (choice === "monthly") return "Abbonamento mensile";
  return "Pacchetto 4 ingressi";
}

export async function requestLabPurchase(input: {
  memberEmail: string;
  memberName: string;
  activitySlug: string;
  activityTitle: string;
  productId?: string;
  sourceId: string;
  choice: LabPurchaseChoice;
  amountEuros?: number;
  stripePriceId?: string;
}): Promise<{ ok: boolean; message: string }> {
  const plan = labPurchaseLabel(input.choice);
  const amountBit =
    typeof input.amountEuros === "number" ? ` · ${input.amountEuros} €` : "";
  const stripeBit = input.stripePriceId ? ` · ${input.stripePriceId}` : "";

  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      message: "Richiesta non disponibile al momento. Contatta Team Zoe in sede o su WhatsApp.",
    };
  }

  const {
    data: { user },
  } = await getSupabase().auth.getUser();
  if (!user) {
    return {
      ok: false,
      message: "Sessione scaduta. Accedi di nuovo e riprova.",
    };
  }

  const { error } = await getSupabase().from("renewal_requests").insert({
    user_id: user.id,
    member_email: input.memberEmail,
    member_name: input.memberName,
    product_id: input.productId || null,
    activity_slug: input.activitySlug,
    activity_title: input.activityTitle,
    plan: `${plan}${amountBit}`,
    pass_id: input.sourceId,
    note: `Checkout socio · ${plan}${amountBit}${stripeBit}`,
    status: "pending",
  });

  if (error) {
    return { ok: false, message: `Invio non riuscito: ${error.message}` };
  }

  return { ok: true, message: "" };
}
