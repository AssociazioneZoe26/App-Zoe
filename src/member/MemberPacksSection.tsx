import { useState } from "react";
import { Link } from "react-router-dom";
import { PackQrCode } from "../components/PackQrCode";
import {
  isEntryPackExhausted,
  type MemberEntryPack,
} from "../lib/entryPacks";
import { mockStartStripeCheckout } from "./checkoutScaffold";

type Props = {
  packs: MemberEntryPack[];
  loading: boolean;
  memberEmail: string;
};

export function MemberPacksSection({ packs, loading, memberEmail }: Props) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [choosingId, setChoosingId] = useState<string | null>(null);

  function buyMore(pack: MemberEntryPack, entries: 4 | 8) {
    // TODO Stripe: aprire Checkout Session per Price ID pack4 / pack8 del prodotto.
    const result = mockStartStripeCheckout({
      kind: "pack_entries",
      sourceId: pack.id,
      productId: pack.product_id,
      activitySlug: pack.product_slug,
      activityTitle: pack.product_title,
      memberEmail,
      entries,
    });
    setChoosingId(null);
    setNotes((current) => ({ ...current, [pack.id]: result.message }));
  }

  return (
    <section className="member-packs">
      <p className="eyebrow">I miei pacchetti</p>
      <h2>QR e ingressi</h2>
      {loading ? <p className="lede">Caricamento pacchetti…</p> : null}
      {!loading && packs.length === 0 ? (
        <p className="lede">Nessun pacchetto ingressi. Quando ne acquisti uno, il QR compare qui.</p>
      ) : (
        <ul className="member-pack-list">
          {packs.map((pack) => {
            const left = Math.max(0, pack.entries_total - pack.entries_used);
            const exhausted = isEntryPackExhausted(pack);
            const usable = pack.status === "active" && left > 0 && !exhausted;
            const choosing = choosingId === pack.id;
            return (
              <li key={pack.id} className="member-pass">
                <div className="member-pass-media">
                  {pack.product_image ? (
                    <Link
                      to={`/attivita/${pack.product_slug}`}
                      className="member-art"
                      aria-label={`${pack.product_title}, apri la scheda`}
                    >
                      <img src={pack.product_image} alt="" />
                    </Link>
                  ) : null}
                  {usable ? (
                    <PackQrCode
                      scanToken={pack.scan_token}
                      label={`QR ingressi ${pack.participant_name}`}
                    />
                  ) : (
                    <p className="member-note">
                      A zero ingressi il pacchetto non è più utilizzabile. Il QR è nascosto.
                    </p>
                  )}
                </div>
                <div>
                  <p className="card-kicker">Laboratorio</p>
                  <h2>{pack.product_title}</h2>
                  <p className={`member-status${usable ? "" : " is-expired"}`}>
                    {usable
                      ? "Attivo"
                      : exhausted || pack.status === "exhausted"
                        ? "Esaurito"
                        : "Non utilizzabile"}
                  </p>
                  <dl className="pass-counts pass-counts-course">
                    <div>
                      <dt>Bambino</dt>
                      <dd>{pack.participant_name || "Da associare"}</dd>
                    </div>
                    <div>
                      <dt>Pacchetto</dt>
                      <dd>{pack.entries_total} ingressi</dd>
                    </div>
                    <div>
                      <dt>Usati</dt>
                      <dd>{pack.entries_used}</dd>
                    </div>
                    <div className="is-left">
                      <dt>Rimasti</dt>
                      <dd>{left}</dd>
                    </div>
                  </dl>
                  <div className="member-pass-actions">
                    {pack.product_slug ? (
                      <Link className="member-back" to={`/attivita/${pack.product_slug}`}>
                        Apri la scheda
                      </Link>
                    ) : null}
                    {exhausted ? (
                      <button
                        type="button"
                        className="btn member-renew"
                        onClick={() =>
                          setChoosingId((current) => (current === pack.id ? null : pack.id))
                        }
                      >
                        Acquista altri ingressi
                      </button>
                    ) : null}
                  </div>
                  {choosing ? (
                    <div className="member-pack-buy" role="group" aria-label="Scegli pacchetto">
                      <p className="member-note">
                        Scegli un nuovo pacchetto. Il pagamento con Stripe arriverà a breve.
                      </p>
                      <div className="member-pack-buy-actions">
                        <button
                          type="button"
                          className="btn member-renew"
                          onClick={() => buyMore(pack, 4)}
                        >
                          Pacchetto 4 ingressi
                        </button>
                        <button
                          type="button"
                          className="btn member-renew"
                          onClick={() => buyMore(pack, 8)}
                        >
                          Pacchetto 8 ingressi
                        </button>
                      </div>
                    </div>
                  ) : null}
                  {notes[pack.id] ? (
                    <p className="member-renew-note">{notes[pack.id]}</p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
