/**
 * Scaffolding for future Stripe Checkout (rinnovo mensile + pacchetti 4/8).
 * Nessuna chiave Stripe, nessun pagamento reale: solo struttura e mock.
 *
 * TODO Stripe: sostituire mockStartStripeCheckout con createCheckoutSession
 * (Price ID da catalogo) + redirect a session.url; webhook per attivare pass/pack.
 */

export type CheckoutKind = "monthly_renewal" | "monthly_new" | "pack_entries";

export type CheckoutIntent = {
  kind: CheckoutKind;
  /** pass locale, id entry_pack remoto, o slug attività per nuovo acquisto */
  sourceId: string;
  productId?: string;
  activitySlug: string;
  activityTitle: string;
  memberEmail: string;
  /** Solo per pacchetti: 4 o 8 ingressi */
  entries?: 4 | 8;
  /** Importo mostrato in UI (anagrafica; Stripe userà il Price ID) */
  amountEuros?: number;
  /** Stripe Price ID (price_…) associato all’offerta */
  stripePriceId?: string;
};

export {
  MONTHLY_REMINDER_LEAD_DAYS,
  daysUntilMonthlyExpiry,
  dismissMonthlyReminder,
  getActiveRemindersForMember,
  markReminderNotified,
  notifyDeviceReminders,
  reminderCopy,
  runMemberRenewalReminderJob,
  runMonthlyRenewalReminderJob,
  shouldShowMonthlyRenewalReminder,
  type MemberAccessReminder,
  type MonthlyRenewalReminder,
  type ReminderKind,
} from "./memberReminders";

export type MockCheckoutResult = {
  ok: true;
  mocked: true;
  message: string;
  intent: CheckoutIntent;
};

/**
 * Mock del futuro Stripe Checkout.
 * TODO Stripe: creare Checkout Session (mode=payment o subscription) e fare redirect.
 */
export function mockStartStripeCheckout(intent: CheckoutIntent): MockCheckoutResult {
  if (intent.kind === "monthly_renewal" || intent.kind === "monthly_new") {
    return {
      ok: true,
      mocked: true,
      intent,
      message:
        "Richiesta di rinnovo mensile pronta. Usa i bottoni Acquista o rinnova in area socio: Team Zoe conferma l’acquisto.",
    };
  }
  return {
    ok: true,
    mocked: true,
    intent,
    message: `Richiesta pacchetto da ${intent.entries} ingressi pronta. Usa i bottoni Acquista o rinnova in area socio: Team Zoe conferma l’acquisto.`,
  };
}
