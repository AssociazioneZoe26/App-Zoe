import { useMemo, useState } from "react";
import { formatEuroAmount } from "../admin/stripePrices";
import { redirectToStripeCheckout } from "../lib/commerce";
import { listLabOfferPrices } from "./labOfferPricing";
import { labPurchaseLabel, type LabPurchaseChoice } from "./labPurchaseRequest";

type Props = {
  accessToken: string | null;
  activitySlug: string;
  productId?: string;
  /** Se true mostra subito i bottoni (promemoria / pack esaurito). */
  openByDefault?: boolean;
  showMonthly?: boolean;
  showPack4?: boolean;
  showPack8?: boolean;
  compact?: boolean;
  participantId?: string | null;
};

export function MemberRenewOptions({
  accessToken,
  activitySlug,
  productId,
  openByDefault = false,
  showMonthly = true,
  showPack4 = true,
  showPack8 = true,
  compact = false,
  participantId = null,
}: Props) {
  const [open, setOpen] = useState(openByDefault);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  const offers = useMemo(
    () =>
      listLabOfferPrices(activitySlug, productId, {
        pack4: showPack4,
        pack8: showPack8,
        monthly: showMonthly,
      }),
    [activitySlug, productId, showPack4, showPack8, showMonthly],
  );

  async function onChoose(choice: LabPurchaseChoice) {
    const offer = offers.find((row) => row.choice === choice);
    if (!offer) return;
    if (!accessToken) {
      setNote("Sessione scaduta. Accedi di nuovo.");
      return;
    }
    setBusy(true);
    setNote("");
    const result = await redirectToStripeCheckout(accessToken, {
      productId,
      productSlug: activitySlug,
      priceOption: offer.priceOption,
      stripePriceId: offer.stripePriceId,
      participantId,
    });
    setBusy(false);
    if (!result.ok) setNote(result.error);
  }

  if (offers.length === 0) {
    return (
      <p className="member-note">
        Prezzi non ancora associati a questa scheda. Contatta Team Zoe in sede.
      </p>
    );
  }

  if (!open) {
    return (
      <div className="member-pass-actions">
        <button
          type="button"
          className="btn member-renew"
          onClick={() => setOpen(true)}
        >
          Acquista o rinnova
        </button>
      </div>
    );
  }

  return (
    <div
      className={compact ? "member-pack-buy" : "purchase-box member-renew-options"}
      role="group"
      aria-label="Paga con Stripe"
    >
      {!compact ? <p className="eyebrow eyebrow-red">Paga con Stripe</p> : null}
      <p className="member-note">
        Tocca un’offerta: si apre Stripe con la cifra del pacchetto.
      </p>
      <div className={compact ? "member-pack-buy-actions" : "purchase-actions"}>
        {offers.map((offer) => (
          <button
            key={offer.choice}
            type="button"
            className={
              offer.choice === "monthly" ? "btn member-renew btn-monthly" : "btn member-renew"
            }
            disabled={busy}
            onClick={() => void onChoose(offer.choice)}
          >
            {labPurchaseLabel(offer.choice)} · {formatEuroAmount(offer.amountEuros)}
            {offer.choice === "monthly" ? "/mese" : ""}
          </button>
        ))}
      </div>
      {note ? <p className="member-renew-note">{note}</p> : null}
    </div>
  );
}
