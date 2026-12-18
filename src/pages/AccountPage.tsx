import { useEffect, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { loadActivity, resolveActivity } from "../admin/productToActivity";
import { Layout } from "../components/Layout";
import { formatCourseDay, formatMeetingCount, isPastEndDate } from "../lib/coursePeriod";
import { getSupabase, isSupabaseConfigured } from "../lib/supabase";
import { memberGateMessage, useMemberAuth } from "../member/MemberAuthContext";
import { SignupPath } from "../member/SignupPath";
import { fetchMemberEntryPacks, type MemberEntryPack } from "../lib/entryPacks";
import { MemberPacksSection } from "../member/MemberPacksSection";
import { ParticipantsPanel } from "../member/ParticipantsPanel";
import {
  dismissMonthlyReminder,
  getActiveRemindersForMember,
  notifyDeviceReminders,
  reminderCopy,
  runMemberRenewalReminderJob,
  shouldShowMonthlyRenewalReminder,
  type MemberAccessReminder,
} from "../member/checkoutScaffold";
import { MemberRenewOptions } from "../member/MemberRenewOptions";
import { resolveLabOfferPrice } from "../member/labOfferPricing";
import { redirectToStripeCheckout } from "../lib/commerce";
import {
  canRenewPass,
  getPassesForMember,
  isPassAccessExpired,
  listPasses,
  monthlyRenewAvailableAt,
  passCounts,
  resolvePassPlan,
  type MemberPass,
} from "../member/passesStore";
import { syncMemberPassesFromActivations } from "../member/syncMemberPasses";

function formatDate(value: Date) {
  return new Intl.DateTimeFormat("it-IT", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(value);
}

function mergePassesBySlug(local: MemberPass[], remote: MemberPass[]) {
  const remoteCourseSlugs = new Set(
    remote
      .filter((pass) => pass.passKind === "course" || pass.plan === "course")
      .map((pass) => pass.activitySlug),
  );
  const byKey = new Map<string, MemberPass>();
  for (const pass of local) {
    if (
      (pass.passKind === "course" || pass.plan === "course") &&
      remoteCourseSlugs.has(pass.activitySlug)
    ) {
      continue;
    }
    byKey.set(pass.activitySlug, pass);
  }
  for (const pass of remote) {
    const key =
      pass.passKind === "course" || pass.plan === "course"
        ? `${pass.activitySlug}::${pass.participantId || pass.id}`
        : pass.activitySlug;
    byKey.set(key, pass);
  }
  return [...byKey.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function AccountPage() {
  const { session, ready, accessToken, logout, refreshProfile } = useMemberAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [passes, setPasses] = useState<MemberPass[]>([]);
  const [entryPacks, setEntryPacks] = useState<MemberEntryPack[]>([]);
  const [renewNotes, setRenewNotes] = useState<Record<string, string>>({});
  const [reminders, setReminders] = useState<MemberAccessReminder[]>([]);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [checkoutBanner, setCheckoutBanner] = useState("");

  useEffect(() => {
    const checkout = searchParams.get("checkout");
    if (checkout === "success") {
      setCheckoutBanner("Pagamento ricevuto. Tra poco vedi il pacchetto aggiornato in area socio.");
      searchParams.delete("checkout");
      setSearchParams(searchParams, { replace: true });
    } else if (checkout === "cancel") {
      setCheckoutBanner("Pagamento annullato. Puoi riprovare quando vuoi.");
      searchParams.delete("checkout");
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    document.title = "La tua area · Zoe";
  }, []);

  useEffect(() => {
    if (!session?.canAccessMemberArea) {
      setPasses([]);
      setEntryPacks([]);
      return;
    }
    syncMemberPassesFromActivations();
    // Job promemoria: pack esauriti + mensilità; notifica sul telefono se permesso.
    const local = getPassesForMember(session.email).filter(
      (pass) => pass.passKind !== "entries" && pass.plan !== "pack",
    );
    setPasses(local);
    refreshReminders(session.email, { email: session.email, passes: listPasses() });

    if (!isSupabaseConfigured()) return;
    setLoadingRemote(true);
    const supabase = getSupabase();
    void (async () => {
      const [ents, packs] = await Promise.all([
        supabase
          .from("entitlements")
          .select(
            "id, kind, status, starts_at, ends_at, updated_at, participant_id, participants(first_name, last_name), products(id, title, slug, kind, preview_image, starts_on, ends_on, sessions)",
          )
          .eq("user_id", session.id)
          .in("status", ["active", "expired"]),
        fetchMemberEntryPacks(session.id),
      ]);

      const remote: MemberPass[] = [];

      for (const row of ents.data ?? []) {
        const product = row.products as
          | {
              id?: string;
              title?: string;
              slug?: string;
              kind?: string;
              preview_image?: string;
              starts_on?: string | null;
              ends_on?: string | null;
              sessions?: string | null;
            }
          | null;
        if (!product?.slug || row.status === "revoked") continue;
        const participant = row.participants as
          | { first_name?: string; last_name?: string }
          | null;
        const child = [participant?.first_name, participant?.last_name]
          .filter(Boolean)
          .join(" ")
          .trim();
        const fromCard =
          row.kind !== "monthly" &&
          (row.kind === "course" || product.kind === "corso" || product.kind === "online");
        const cardStart = fromCard ? product.starts_on || undefined : undefined;
        const cardEnd = fromCard ? product.ends_on || undefined : undefined;
        const expired =
          row.status === "expired" ||
          isPastEndDate(fromCard ? cardEnd : (row.ends_at as string | null));
        remote.push({
          id: `remote_ent_${row.id}`,
          memberEmail: session.email,
          memberName: session.name,
          activitySlug: product.slug,
          activityTitle: product.title || "Corso",
          previewImage: product.preview_image || "",
          productId: product.id,
          passKind: "course",
          plan: row.kind === "monthly" ? "monthly" : "course",
          status: expired ? "expired" : "active",
          entries: [],
          paymentChannel: "sede",
          startsAt: fromCard ? cardStart : (row.starts_at as string | null) || undefined,
          endsAt: fromCard ? cardEnd : (row.ends_at as string | null) || undefined,
          participantId: (row.participant_id as string | null) ?? null,
          participantName: child || null,
          updatedAt: row.updated_at || new Date().toISOString(),
        });
        await loadActivity(product.slug);
      }

      setEntryPacks(packs);
      for (const pack of packs) {
        if (pack.product_slug) await loadActivity(pack.product_slug);
      }

      const merged = mergePassesBySlug(getPassesForMember(session.email), remote).filter(
        (pass) => pass.passKind !== "entries" && pass.plan !== "pack",
      );
      setPasses(merged);
      refreshReminders(session.email, {
        email: session.email,
        passes: [...listPasses(), ...merged],
        packs,
      });
      setLoadingRemote(false);
    })();
  }, [session]);

  function refreshReminders(
    email: string,
    input: { email?: string; passes?: MemberPass[]; packs?: MemberEntryPack[] },
  ) {
    const { created } = runMemberRenewalReminderJob({ ...input, email });
    setReminders(getActiveRemindersForMember(email));
    if (created.length > 0) {
      void notifyDeviceReminders(created).then(() =>
        setReminders(getActiveRemindersForMember(email)),
      );
    }
  }

  async function requestRenew(pass: MemberPass) {
    if (!accessToken) {
      setRenewNotes((current) => ({
        ...current,
        [pass.id]: "Sessione scaduta. Accedi di nuovo.",
      }));
      return;
    }
    const plan = resolvePassPlan(pass);
    const choice =
      plan === "monthly" ? "monthly" : plan === "pack" && pass.entries.length >= 8 ? "pack8" : "pack4";
    const offer = resolveLabOfferPrice(choice, pass.activitySlug, pass.productId);
    if (!offer) {
      setRenewNotes((current) => ({
        ...current,
        [pass.id]: "Prezzo Stripe non trovato per questa offerta.",
      }));
      return;
    }
    const result = await redirectToStripeCheckout(accessToken, {
      productId: pass.productId,
      productSlug: pass.activitySlug,
      priceOption: offer.priceOption,
      stripePriceId: offer.stripePriceId,
      participantId: pass.participantId,
    });
    if (!result.ok) {
      setRenewNotes((current) => ({ ...current, [pass.id]: result.error }));
    }
  }

  function onDismissReminder(reminder: MemberAccessReminder) {
    dismissMonthlyReminder(reminder.id);
    setReminders(getActiveRemindersForMember(session!.email));
  }

  if (!ready) {
    return (
      <Layout variant="academy">
        <section className="member">
          <p className="lede">Caricamento…</p>
        </section>
      </Layout>
    );
  }

  if (!session) {
    return <Navigate to="/accedi/associati" replace />;
  }

  const gate = memberGateMessage(session);

  if (!session.canAccessMemberArea) {
    return (
      <Layout variant="academy">
        <section className="member">
          <div className="member-head">
            <p className="eyebrow">La tua area</p>
            <h1>Ciao, {session.name.split(" ")[0] || "socio"}.</h1>
            <p className="lede">Account: {session.email}</p>
          </div>
          <div className="member-status-card">
            <h2>Iscrizione in corso</h2>
            <p>{gate}</p>
            <SignupPath
              emailDone={session.emailVerified}
              approved={session.memberStatus === "approved"}
            />
            <p className="member-note">
              Lo stato attuale è <strong>{session.memberStatus}</strong>
              {session.emailVerified ? " · email verificata" : " · email da confermare"}.
            </p>
            <div className="member-pass-actions">
              <button type="button" className="btn member-renew" onClick={() => void refreshProfile()}>
                Aggiorna stato
              </button>
              <button type="button" className="admin-logout" onClick={() => void logout()}>
                Esci
              </button>
            </div>
          </div>
        </section>
      </Layout>
    );
  }

  return (
    <Layout variant="academy">
      <section className="member">
        <div className="member-head">
          <p className="eyebrow">La tua area</p>
          <h1>Ciao, {session.name.split(" ")[0]}.</h1>
          <p className="lede">
            Account socio: {session.email}. Il primo pacchetto, corso o laboratorio lo attiva Team
            Zoe dopo il pagamento in sede. Da qui rinnovi l’abbonamento mensile, prendi un nuovo
            pacchetto o acquisti un nuovo corso con Stripe.
          </p>
        </div>

        <ParticipantsPanel guardianId={session.id} enabled />

        {checkoutBanner ? <p className="member-renew-note">{checkoutBanner}</p> : null}

        {reminders.length > 0 ? (
          <section className="member-renewal-reminders" aria-label="Promemoria rinnovo">
            <p className="eyebrow eyebrow-red">Promemoria</p>
            <h2>Da rinnovare</h2>
            <ul className="member-reminder-list">
              {reminders.map((reminder) => {
                const copy = reminderCopy(reminder);
                const pack = entryPacks.find((item) => item.id === reminder.sourceId);
                return (
                  <li
                    key={reminder.id}
                    className={`member-reminder-card member-reminder-${reminder.kind}`}
                  >
                    <p className="member-reminder-title">{copy.title}</p>
                    <p className="member-note">{copy.body}</p>
                    <MemberRenewOptions
                      openByDefault
                      compact
                      accessToken={accessToken}
                      activitySlug={reminder.activitySlug}
                      productId={reminder.productId || pack?.product_id}
                      participantId={pack?.participant_id}
                    />
                    <div className="member-pass-actions">
                      <button
                        type="button"
                        className="member-back"
                        onClick={() => onDismissReminder(reminder)}
                      >
                        Nascondi
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        <MemberPacksSection
          packs={entryPacks}
          loading={loadingRemote}
          accessToken={accessToken}
        />

        {passes.length === 0 ? (
          <p className="lede">
            {loadingRemote
              ? "Caricamento corsi associati…"
              : "Nessun corso ancora. Team Zoe attiva il primo pacchetto, corso o laboratorio dopo il pagamento in sede."}
          </p>
        ) : (
          <div className="member-pass-list">
            {passes.map((pass) => {
              const activity = resolveActivity(pass.activitySlug);
              const poster = activity?.image || pass.previewImage;
              const counts = passCounts(pass);
              const plan = resolvePassPlan(pass);
              const fromCard = plan === "course" || pass.passKind === "course";
              const courseStart = fromCard
                ? activity
                  ? activity.courseStartsOn
                  : pass.startsAt
                : pass.startsAt;
              const courseEnd = fromCard
                ? activity
                  ? activity.courseEndsOn
                  : pass.endsAt
                : pass.endsAt;
              const accessExpired = fromCard
                ? pass.status === "expired" || isPastEndDate(courseEnd)
                : isPassAccessExpired(pass);
              const monthlyDueSoon =
                plan === "monthly" && shouldShowMonthlyRenewalReminder(pass);
              const showRenew =
                plan !== "course" &&
                plan !== "none" &&
                (canRenewPass(pass) || monthlyDueSoon);
              const statusLabel =
                pass.status === "expired" || accessExpired
                  ? plan === "monthly" || plan === "course"
                    ? "Scaduto"
                    : plan === "pack"
                      ? "Esaurito"
                      : "Disattivato"
                  : monthlyDueSoon
                    ? "In scadenza"
                    : "Attivo";
              return (
                <article key={pass.id} className="member-pass">
                  {poster ? (
                    <Link
                      to={`/attivita/${pass.activitySlug}`}
                      className="member-art"
                      aria-label={`${pass.activityTitle}, apri la scheda`}
                    >
                      <img src={poster} alt="" />
                    </Link>
                  ) : (
                    <Link
                      to={`/attivita/${pass.activitySlug}`}
                      className="member-art member-art-fallback"
                      aria-label={`${pass.activityTitle}, apri la scheda`}
                    >
                      <span>{pass.activityTitle}</span>
                    </Link>
                  )}
                  <div>
                    <p className="card-kicker">{activity?.eyebrow || "Corso associato"}</p>
                    <h2>{pass.activityTitle}</h2>
                    <p
                      className={`member-status${
                        pass.status === "expired" || accessExpired ? " is-expired" : ""
                      }`}
                    >
                      {statusLabel}
                      {activity?.age ? ` · ${activity.age}` : ""}
                    </p>
                    {plan === "course" || pass.passKind === "course" ? (
                      <dl className="pass-counts pass-counts-course">
                        <div>
                          <dt>Bambino</dt>
                          <dd>{pass.participantName || "Da associare"}</dd>
                        </div>
                        <div>
                          <dt>Incontri</dt>
                          <dd>{formatMeetingCount(activity?.sessions)}</dd>
                        </div>
                        <div>
                          <dt>Inizio</dt>
                          <dd>{courseStart ? formatCourseDay(courseStart) : "Da definire"}</dd>
                        </div>
                        <div className="is-left">
                          <dt>Fine</dt>
                          <dd>{courseEnd ? formatCourseDay(courseEnd) : "Da definire"}</dd>
                        </div>
                      </dl>
                    ) : plan === "monthly" ? (
                      <>
                        <dl className="pass-counts">
                          <div>
                            <dt>Abbonamento</dt>
                            <dd>Mensile</dd>
                          </div>
                          <div className="is-left">
                            <dt>Scade</dt>
                            <dd>
                              {(() => {
                                const when = monthlyRenewAvailableAt(pass);
                                if (!when) return "—";
                                return accessExpired
                                  ? "Scaduto"
                                  : formatDate(when);
                              })()}
                            </dd>
                          </div>
                        </dl>
                        <p className="member-note">
                          {accessExpired
                            ? "Abbonamento scaduto: puoi rinnovare la quota mensile."
                            : monthlyDueSoon
                              ? "La quota mensile sta per scadere: puoi rinnovarla ora."
                              : "Abbonamento di 30 giorni. Il promemoria e Rinnova compaiono vicino alla scadenza."}
                        </p>
                      </>
                    ) : (
                      <>
                        <dl className="pass-counts">
                          <div>
                            <dt>Acquistati</dt>
                            <dd>{counts.purchased}</dd>
                          </div>
                          <div>
                            <dt>Usati</dt>
                            <dd>{counts.used}</dd>
                          </div>
                          <div className="is-left">
                            <dt>Rimasti</dt>
                            <dd>{counts.left}</dd>
                          </div>
                        </dl>
                        <ol
                          className="tokens"
                          aria-label={`${counts.purchased} ingressi, ${counts.used} usati e ${counts.left} rimasti`}
                        >
                          {pass.entries.map((entry) => (
                            <li
                              key={entry.index}
                              className={entry.used ? "is-used" : "is-left"}
                            >
                              <span className="token-label">
                                {entry.used ? "Usato" : "Rimasto"}
                              </span>
                            </li>
                          ))}
                        </ol>
                        <p className="member-note">
                          {accessExpired
                            ? "Pacchetto esaurito: puoi richiedere il rinnovo."
                            : `${counts.used} ingressi usati · ${counts.left} ancora da usare`}
                        </p>
                      </>
                    )}
                    <div className="member-pass-actions">
                      <Link className="member-back" to={`/attivita/${pass.activitySlug}`}>
                        Apri la scheda
                      </Link>
                      {showRenew ? (
                        <button
                          type="button"
                          className="btn member-renew"
                          onClick={() => void requestRenew(pass)}
                        >
                          Rinnova
                        </button>
                      ) : null}
                    </div>
                    {renewNotes[pass.id] ? (
                      <p className="member-renew-note">{renewNotes[pass.id]}</p>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </Layout>
  );
}
