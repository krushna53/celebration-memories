import "server-only";

import { sendPaymentAlertEmail } from "@/lib/email";
import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * Emails PAYMENT_ALERT_EMAIL (info@krushna53.com) about every payment made to
 * EveryMoment: event plans, wedding designs, edit unlocks, Event Mailer plans,
 * consultations and wizard payments. Tickets that guests buy from a host go to
 * that host's own account, so they aren't included.
 *
 * Each payment has one row in payment_alerts, written as soon as the provider
 * confirms it and before anything is fulfilled. So the owner hears about a
 * payment even when fulfilment fails, is told once, and an email that couldn't
 * be sent is retried by the mailer-automations job.
 *
 * Nothing here throws: an alert must never get in the way of a payment.
 */
export interface PaymentAlert {
  /** Unique per payment, e.g. "plan:<order id>". */
  reference: string;
  item: string;
  /** Smallest currency unit (paise). */
  amountMinor: number;
  currency: string;
  payer: { name?: string | null; email?: string | null; phone?: string | null };
  /** Extra lines for the email, e.g. the time of a call. */
  details?: string[];
  adminPath?: string;
}

interface AlertRow {
  reference: string;
  item: string;
  amount_minor: number;
  currency: string;
  payer_name: string | null;
  payer_email: string | null;
  payer_phone: string | null;
  details: string[];
  admin_path: string | null;
  note: string | null;
}

const DUPLICATE = "23505";

function toRow(alert: PaymentAlert): AlertRow {
  return {
    reference: alert.reference,
    item: alert.item,
    amount_minor: alert.amountMinor,
    currency: alert.currency.toUpperCase(),
    payer_name: alert.payer.name ?? null,
    payer_email: alert.payer.email ?? null,
    payer_phone: alert.payer.phone ?? null,
    details: alert.details ?? [],
    admin_path: alert.adminPath ?? null,
    note: null,
  };
}

async function email(row: AlertRow): Promise<boolean> {
  return sendPaymentAlertEmail({
    reference: row.reference,
    item: row.item,
    amountMinor: row.amount_minor,
    currency: row.currency,
    payerName: row.payer_name,
    payerEmail: row.payer_email,
    payerPhone: row.payer_phone,
    details: row.details,
    adminPath: row.admin_path,
    note: row.note,
  });
}

async function deliver(reference: string, note: string | null): Promise<boolean> {
  try {
    const db = supabaseAdmin();
    if (note) await db.from("payment_alerts").update({ note }).eq("reference", reference).is("sent_at", null);
    const { data, error } = await db.rpc("claim_payment_alert", { target: reference });
    if (error) throw new Error(error.message);
    const row = (data as AlertRow[] | null)?.[0];
    if (!row || !(await email(row))) return false;
    await db.from("payment_alerts").update({ sent_at: new Date().toISOString() }).eq("reference", reference);
    return true;
  } catch (err) {
    console.error("[payment-alerts] couldn't send", reference, err instanceof Error ? err.message : err);
    return false;
  }
}

/** Runs `fulfil` for a payment the provider has confirmed, and tells the owner how it went. */
export async function withPaymentAlert<T extends string | void>(alert: PaymentAlert, fulfil: () => Promise<T>): Promise<T> {
  const row = toRow(alert);
  let recorded = false;
  try {
    const { error } = await supabaseAdmin().from("payment_alerts").insert(row);
    recorded = !error || error.code === DUPLICATE;
    if (!recorded) console.error("[payment-alerts] couldn't record", alert.reference, error?.message);
  } catch (err) {
    console.error("[payment-alerts] couldn't record", alert.reference, err instanceof Error ? err.message : err);
  }
  // Without the row there is no retry and no duplicate check, so send it directly.
  const tell = async (note: string | null) => {
    if (recorded) await deliver(alert.reference, note);
    else await email({ ...row, note }).catch(() => false);
  };

  let result: T;
  try {
    result = await fulfil();
  } catch (err) {
    await tell("The payment went through, but what they bought hasn't been given to them yet. Please check it.");
    throw err;
  }
  await tell(result === "review" ? "This payment needs a decision from you before the customer gets what they bought." : null);
  return result;
}

/** Tells the owner about a payment that needs no fulfilment here. */
export async function sendPaymentAlert(alert: PaymentAlert): Promise<void> {
  await withPaymentAlert(alert, async () => undefined);
}

/** Sends alerts that failed earlier. Called by the mailer-automations job every half hour. */
export async function retryPaymentAlerts(): Promise<number> {
  const settled = new Date(Date.now() - 5 * 60_000).toISOString();
  const { data, error } = await supabaseAdmin()
    .from("payment_alerts").select("reference").is("sent_at", null).lt("created_at", settled)
    .order("created_at").limit(20);
  if (error) {
    console.error("[payment-alerts] couldn't list unsent alerts", error.message);
    return 0;
  }
  let sent = 0;
  for (const { reference } of data as { reference: string }[]) if (await deliver(reference, null)) sent += 1;
  return sent;
}

/** The email address behind a signed-in customer's id. */
export async function customerEmail(userId: string): Promise<string | null> {
  try {
    const { data } = await supabaseAdmin().auth.admin.getUserById(userId);
    return data.user?.email ?? null;
  } catch {
    return null;
  }
}
