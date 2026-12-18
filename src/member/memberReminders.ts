/**
 * Promemoria rinnovo in area socio + notifica sul telefono (Notification API).
 * Pack esauriti (4/8) e mensilità in scadenza / terminate.
 */

import { isEntryPackExhausted, type MemberEntryPack } from "../lib/entryPacks";
import {
  isPassAccessExpired,
  monthlyRenewAvailableAt,
  resolvePassPlan,
  type MemberPass,
} from "./passesStore";

export type ReminderKind = "pack_exhausted" | "monthly_ending" | "monthly_ended";

export type MemberAccessReminder = {
  id: string;
  kind: ReminderKind;
  /** pass locale o entry_pack id */
  sourceId: string;
  memberEmail: string;
  activitySlug: string;
  activityTitle: string;
  productId?: string;
  /** Scadenza mensile (ISO) */
  expiresAt?: string;
  /** 4 o 8 se pack esaurito */
  entriesTotal?: 4 | 8;
  createdAt: string;
  /** Chiave anti-duplicato (mese o pack+stato) */
  cycleKey: string;
  dismissed?: boolean;
  notifiedAt?: string;
};

/** Compat con il nome precedente. */
export type MonthlyRenewalReminder = MemberAccessReminder;

const REMINDERS_KEY = "zoe-member-access-reminders";
const LEGACY_KEY = "zoe-monthly-renewal-reminders";
/** Giorni prima della scadenza mensile in cui far comparire il promemoria. */
export const MONTHLY_REMINDER_LEAD_DAYS = 5;

function cycleKeyForMonth(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function normalizeReminder(raw: Partial<MemberAccessReminder> & { passId?: string }): MemberAccessReminder | null {
  const sourceId = raw.sourceId || raw.passId;
  if (!sourceId || !raw.memberEmail || !raw.activitySlug || !raw.activityTitle) return null;
  const kind: ReminderKind =
    raw.kind === "pack_exhausted" || raw.kind === "monthly_ending" || raw.kind === "monthly_ended"
      ? raw.kind
      : Date.parse(raw.expiresAt || "") <= Date.now()
        ? "monthly_ended"
        : "monthly_ending";
  return {
    id: raw.id || `rem_${sourceId}_${raw.cycleKey || "x"}`,
    kind,
    sourceId,
    memberEmail: String(raw.memberEmail).trim().toLowerCase(),
    activitySlug: raw.activitySlug,
    activityTitle: raw.activityTitle,
    productId: raw.productId,
    expiresAt: raw.expiresAt,
    entriesTotal: raw.entriesTotal === 8 ? 8 : raw.entriesTotal === 4 ? 4 : undefined,
    createdAt: raw.createdAt || new Date().toISOString(),
    cycleKey: raw.cycleKey || cycleKeyForMonth(),
    dismissed: Boolean(raw.dismissed),
    notifiedAt: raw.notifiedAt,
  };
}

function readReminders(): MemberAccessReminder[] {
  try {
    const raw = localStorage.getItem(REMINDERS_KEY) || localStorage.getItem(LEGACY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Array<Partial<MemberAccessReminder> & { passId?: string }>;
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizeReminder).filter((item): item is MemberAccessReminder => Boolean(item));
  } catch {
    return [];
  }
}

function writeReminders(reminders: MemberAccessReminder[]) {
  localStorage.setItem(REMINDERS_KEY, JSON.stringify(reminders));
}

export function daysUntilMonthlyExpiry(pass: MemberPass): number | null {
  if (resolvePassPlan(pass) !== "monthly") return null;
  const when = monthlyRenewAvailableAt(pass);
  if (!when) return null;
  const ms = when.getTime() - Date.now();
  return Math.ceil(ms / (24 * 60 * 60 * 1000));
}

/** Promemoria mensile: entro la finestra pre-scadenza oppure già scaduto. */
export function shouldShowMonthlyRenewalReminder(pass: MemberPass): boolean {
  if (resolvePassPlan(pass) !== "monthly") return false;
  if (pass.status === "expired" || isPassAccessExpired(pass)) return true;
  const days = daysUntilMonthlyExpiry(pass);
  if (days == null) return false;
  return days <= MONTHLY_REMINDER_LEAD_DAYS;
}

export function reminderCopy(reminder: MemberAccessReminder): { title: string; body: string; cta: string } {
  const name = reminder.activityTitle;
  if (reminder.kind === "pack_exhausted") {
    const size = reminder.entriesTotal === 8 ? 8 : 4;
    return {
      title: "Ingressi terminati",
      body: `Hai usato tutti i ${size} ingressi di «${name}». Rinnova ora con un nuovo pacchetto.`,
      cta: "Rinnova ora",
    };
  }
  if (reminder.kind === "monthly_ended") {
    return {
      title: "Mensilità terminata",
      body: `L’abbonamento mensile di «${name}» è scaduto. Rinnova per continuare gli incontri.`,
      cta: "Rinnova mensilità",
    };
  }
  const when = reminder.expiresAt
    ? new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long" }).format(
        new Date(reminder.expiresAt),
      )
    : null;
  return {
    title: "Mensilità in scadenza",
    body: when
      ? `L’abbonamento mensile di «${name}» scade il ${when}. Rinnova in tempo.`
      : `L’abbonamento mensile di «${name}» sta per scadere. Rinnova in tempo.`,
    cta: "Rinnova mensilità",
  };
}

/**
 * Crea/aggiorna promemoria per pack esauriti e mensilità.
 * Restituisce i soli promemoria appena creati (per notifiche telefono).
 */
export function runMemberRenewalReminderJob(input: {
  email?: string;
  passes?: MemberPass[];
  packs?: MemberEntryPack[];
}): { created: MemberAccessReminder[]; reminders: MemberAccessReminder[] } {
  const existing = readReminders();
  const byKey = new Set(existing.map((item) => `${item.sourceId}::${item.cycleKey}::${item.kind}`));
  const created: MemberAccessReminder[] = [];
  const next = [...existing];
  const monthCycle = cycleKeyForMonth();
  const fallbackEmail = input.email?.trim().toLowerCase() || "";

  for (const pass of input.passes || []) {
    if (!shouldShowMonthlyRenewalReminder(pass)) continue;
    const ended = pass.status === "expired" || isPassAccessExpired(pass);
    const kind: ReminderKind = ended ? "monthly_ended" : "monthly_ending";
    const cycleKey = ended ? `ended:${monthCycle}` : `ending:${monthCycle}`;
    const key = `${pass.id}::${cycleKey}::${kind}`;
    if (byKey.has(key)) continue;
    const expiresAt =
      monthlyRenewAvailableAt(pass)?.toISOString() ||
      pass.endsAt ||
      new Date().toISOString();
    const reminder: MemberAccessReminder = {
      id: `rem_${kind}_${pass.id}_${cycleKey}`,
      kind,
      sourceId: pass.id,
      memberEmail: pass.memberEmail.trim().toLowerCase() || fallbackEmail,
      activitySlug: pass.activitySlug,
      activityTitle: pass.activityTitle,
      productId: pass.productId,
      expiresAt,
      createdAt: new Date().toISOString(),
      cycleKey,
    };
    next.unshift(reminder);
    byKey.add(key);
    created.push(reminder);
  }

  for (const pack of input.packs || []) {
    if (!isEntryPackExhausted(pack)) continue;
    if (pack.entries_total !== 4 && pack.entries_total !== 8) continue;
    const kind: ReminderKind = "pack_exhausted";
    const cycleKey = `pack:${pack.entries_used}/${pack.entries_total}`;
    const key = `${pack.id}::${cycleKey}::${kind}`;
    if (byKey.has(key)) continue;
    const reminder: MemberAccessReminder = {
      id: `rem_${kind}_${pack.id}_${cycleKey.replace("/", "-")}`,
      kind,
      sourceId: pack.id,
      memberEmail: fallbackEmail,
      activitySlug: pack.product_slug,
      activityTitle: pack.product_title,
      productId: pack.product_id,
      entriesTotal: pack.entries_total === 8 ? 8 : 4,
      createdAt: new Date().toISOString(),
      cycleKey,
    };
    next.unshift(reminder);
    byKey.add(key);
    created.push(reminder);
  }

  writeReminders(next);
  return { created, reminders: next };
}

/** Compat: job solo pass mensili (admin / vecchie chiamate). */
export function runMonthlyRenewalReminderJob(passes: MemberPass[]) {
  const result = runMemberRenewalReminderJob({ passes });
  return { created: result.created.length, reminders: result.reminders };
}

export function getActiveRemindersForMember(email: string): MemberAccessReminder[] {
  const normalized = email.trim().toLowerCase();
  return readReminders().filter(
    (item) => !item.dismissed && item.memberEmail === normalized,
  );
}

export function dismissMonthlyReminder(id: string) {
  writeReminders(
    readReminders().map((item) => (item.id === id ? { ...item, dismissed: true } : item)),
  );
}

export function markReminderNotified(id: string) {
  const when = new Date().toISOString();
  writeReminders(
    readReminders().map((item) => (item.id === id ? { ...item, notifiedAt: when } : item)),
  );
}

/** Chiede permesso notifiche (una volta) e mostra il banner sul telefono. */
export async function notifyDeviceReminders(reminders: MemberAccessReminder[]) {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return { ok: false as const, reason: "unsupported" };
  }
  const pending = reminders.filter((item) => !item.notifiedAt && !item.dismissed);
  if (pending.length === 0) return { ok: true as const, shown: 0 };

  let permission = Notification.permission;
  if (permission === "default") {
    try {
      permission = await Notification.requestPermission();
    } catch {
      return { ok: false as const, reason: "denied" };
    }
  }
  if (permission !== "granted") return { ok: false as const, reason: "denied" };

  let shown = 0;
  for (const reminder of pending) {
    const copy = reminderCopy(reminder);
    try {
      const notification = new Notification(copy.title, {
        body: copy.body,
        tag: reminder.id,
        lang: "it",
      });
      notification.onclick = () => {
        window.focus();
        notification.close();
      };
      markReminderNotified(reminder.id);
      shown += 1;
    } catch {
      // iOS Safari / policy: ignora
    }
  }
  return { ok: true as const, shown };
}
