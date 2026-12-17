/**
 * Scaffolding for future Stripe Checkout (rinnovo mensile + pacchetti 4/8).
 * Nessuna chiave Stripe, nessun pagamento reale: solo struttura e mock.
 *
 * TODO Stripe: sostituire mockStartStripeCheckout con createCheckoutSession
 * (Price ID da catalogo) + redirect a session.url; webhook per attivare pass/pack.
 */

import {
  isPassAccessExpired,
  monthlyRenewAvailableAt,
  resolvePassPlan,
  type MemberPass,
} from "./passesStore";

export type CheckoutKind = "monthly_renewal" | "pack_entries";

export type CheckoutIntent = {
  kind: CheckoutKind;
  /** pass locale o id entry_pack remoto */
  sourceId: string;
  productId?: string;
  activitySlug: string;
  activityTitle: string;
  memberEmail: string;
  /** Solo per pacchetti: 4 o 8 ingressi */
  entries?: 4 | 8;
};

export type MonthlyRenewalReminder = {
  id: string;
  passId: string;
  memberEmail: string;
  activitySlug: string;
  activityTitle: string;
  productId?: string;
  expiresAt: string;
  createdAt: string;
  /** Giorno YYYY-MM-DD in cui è stato generato (job mensile / mock) */
  cycleKey: string;
  dismissed?: boolean;
};

const REMINDERS_KEY = "zoe-monthly-renewal-reminders";
/** Giorni prima della scadenza in cui far comparire il promemoria. */
export const MONTHLY_REMINDER_LEAD_DAYS = 5;

function readReminders(): MonthlyRenewalReminder[] {
  try {
    const raw = localStorage.getItem(REMINDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as MonthlyRenewalReminder[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeReminders(reminders: MonthlyRenewalReminder[]) {
  localStorage.setItem(REMINDERS_KEY, JSON.stringify(reminders));
}

function cycleKeyFor(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function daysUntilMonthlyExpiry(pass: MemberPass): number | null {
  if (resolvePassPlan(pass) !== "monthly") return null;
  const when = monthlyRenewAvailableAt(pass);
  if (!when) return null;
  const ms = when.getTime() - Date.now();
  return Math.ceil(ms / (24 * 60 * 60 * 1000));
}

/** Promemoria attivo: entro la finestra pre-scadenza oppure già scaduto. */
export function shouldShowMonthlyRenewalReminder(pass: MemberPass): boolean {
  if (resolvePassPlan(pass) !== "monthly") return false;
  if (pass.status === "expired" || isPassAccessExpired(pass)) return true;
  const days = daysUntilMonthlyExpiry(pass);
  if (days == null) return false;
  return days <= MONTHLY_REMINDER_LEAD_DAYS;
}

/**
 * Job mock “mensile”: scansiona i pass mensili e crea/aggiorna i promemoria.
 * Punto di innesto futuro: cron Supabase / Edge Function o scheduler esterno.
 */
export function runMonthlyRenewalReminderJob(passes: MemberPass[]): {
  created: number;
  reminders: MonthlyRenewalReminder[];
} {
  const cycle = cycleKeyFor();
  const existing = readReminders();
  const byPassCycle = new Set(
    existing.map((item) => `${item.passId}::${item.cycleKey}`),
  );
  let created = 0;
  const next = [...existing];

  for (const pass of passes) {
    if (!shouldShowMonthlyRenewalReminder(pass)) continue;
    const key = `${pass.id}::${cycle}`;
    if (byPassCycle.has(key)) continue;
    const expiresAt =
      monthlyRenewAvailableAt(pass)?.toISOString() ||
      pass.endsAt ||
      new Date().toISOString();
    next.unshift({
      id: `rem_${pass.id}_${cycle}`,
      passId: pass.id,
      memberEmail: pass.memberEmail.trim().toLowerCase(),
      activitySlug: pass.activitySlug,
      activityTitle: pass.activityTitle,
      productId: pass.productId,
      expiresAt,
      createdAt: new Date().toISOString(),
      cycleKey: cycle,
    });
    byPassCycle.add(key);
    created += 1;
  }

  writeReminders(next);
  return { created, reminders: next };
}

export function getActiveRemindersForMember(email: string): MonthlyRenewalReminder[] {
  const normalized = email.trim().toLowerCase();
  return readReminders().filter(
    (item) => item.memberEmail === normalized && !item.dismissed,
  );
}

export function dismissMonthlyReminder(id: string) {
  writeReminders(
    readReminders().map((item) =>
      item.id === id ? { ...item, dismissed: true } : item,
    ),
  );
}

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
  if (intent.kind === "monthly_renewal") {
    return {
      ok: true,
      mocked: true,
      intent,
      message:
        "Scaffolding Stripe: qui si aprirà il Checkout per rinnovare la quota mensile. Nessun pagamento reale ancora.",
    };
  }
  return {
    ok: true,
    mocked: true,
    intent,
    message: `Scaffolding Stripe: qui si aprirà il Checkout per un pacchetto da ${intent.entries} ingressi. Nessun pagamento reale ancora.`,
  };
}
