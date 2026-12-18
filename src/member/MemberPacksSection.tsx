import { Link } from "react-router-dom";
import { PackQrCode } from "../components/PackQrCode";
import {
  isEntryPackExhausted,
  type MemberEntryPack,
} from "../lib/entryPacks";
import { MemberRenewOptions } from "./MemberRenewOptions";

type Props = {
  packs: MemberEntryPack[];
  loading: boolean;
  accessToken: string | null;
};

export function MemberPacksSection({ packs, loading, accessToken }: Props) {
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
                  </div>
                  {exhausted ? (
                    <>
                      <p className="member-reminder-title" style={{ marginTop: 12 }}>
                        Ingressi terminati
                      </p>
                      <p className="member-note">
                        Hai usato tutti i {pack.entries_total} ingressi di «{pack.product_title}».
                        Paga con Stripe la cifra del nuovo pacchetto.
                      </p>
                    </>
                  ) : null}
                  <MemberRenewOptions
                    openByDefault={exhausted}
                    compact
                    accessToken={accessToken}
                    activitySlug={pack.product_slug}
                    productId={pack.product_id}
                    participantId={pack.participant_id}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
