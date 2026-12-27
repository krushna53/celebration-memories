import "server-only";
import { randomBytes, randomUUID } from "node:crypto";

import { createCashfreeOrder, getCashfreeOrder, isCashfreeOrderPaid, terminateCashfreeOrder, type CashfreeEnvironment, type CashfreeOrder } from "@/lib/cashfree";
import { SITE_URL, WIZARD_LEAD_NOTIFICATION } from "@/lib/constants";
import {
  CONSULTATION_PLANS, callTimeLabel, callTimes, isOpenSlot, openSlots,
  type ConsultationHours, type ConsultationPlanId, type SlotDay,
} from "@/lib/consultations";
import { sendConsultationEmail } from "@/lib/email";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { cashfreeSettings } from "@/services/cashfree-settings";
import { withPaymentAlert } from "@/services/payment-alerts";

/**
 * Paid consultation calls. The customer has no account: the booking's token is
 * their key to it. A time is held while they pay (the database refuses
 * overlapping calls), and is given back when the payment page expires.
 */
export const CONSULTATION_ORDER_PREFIX = "consult_";
const CHECKOUT_MINUTES = 20;
const MAX_TRIES_PER_HOUR = 6;
const OVERLAP = "23P01";
const TOKEN = /^[\w-]{32}$/;
const ORDER_ID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/;

export type ConsultationStatus = "pending" | "paid" | "review" | "expired" | "completed" | "cancelled";

export interface Consultation {
  id: string;
  token: string;
  plan: ConsultationPlanId;
  amount_paise: number;
  currency: string;
  environment: CashfreeEnvironment;
  status: ConsultationStatus;
  name: string;
  email: string;
  phone: string;
  topic: string | null;
  starts_at: string;
  ends_at: string;
  blocked_until: string;
  meet_link: string | null;
  created_at: string;
  paid_at: string | null;
}

/** A problem the customer can read and act on. */
export class ConsultationError extends Error {}

const table = () => supabaseAdmin().from("consultations");
const remoteId = (id: string) => CONSULTATION_ORDER_PREFIX + id;
const siteUrl = SITE_URL.replace(/\/$/, "");
export const bookingPath = (token: string) => `/consultation/booking/${token}`;

/** Test payments only count while developing: on the real site they'd give calls away. */
async function checkoutEnvironment(): Promise<CashfreeEnvironment | null> {
  const { appId, secretKey, environment } = await cashfreeSettings();
  if (!appId || !secretKey) return null;
  return environment === "production" || process.env.NODE_ENV !== "production" ? (environment as CashfreeEnvironment) : null;
}

// --- settings ---------------------------------------------------------------

export interface ConsultationSettings extends ConsultationHours {
  meetLink: string | null;
}

export async function getConsultationSettings(): Promise<ConsultationSettings> {
  const { data, error } = await supabaseAdmin().from("consultation_settings").select("*").single<{
    meet_link: string | null; days: number[]; start_hour: number; end_hour: number; blocked_dates: string[]; paused: boolean;
  }>();
  if (error) throw new Error(error.message);
  return { meetLink: data.meet_link, days: data.days, startHour: data.start_hour, endHour: data.end_hour, blockedDates: data.blocked_dates, paused: data.paused };
}

export async function saveConsultationSettings(s: ConsultationSettings): Promise<void> {
  const { error } = await supabaseAdmin().from("consultation_settings").update({
    meet_link: s.meetLink, days: s.days, start_hour: s.startHour, end_hour: s.endHour, blocked_dates: s.blockedDates, paused: s.paused,
  }).eq("id", true);
  if (error) throw new Error(error.message);
}

// --- times ------------------------------------------------------------------

/** Gives back times held by payment pages that have expired. */
async function releaseAbandoned(): Promise<void> {
  const before = new Date(Date.now() - (CHECKOUT_MINUTES + 2) * 60_000).toISOString();
  const { data } = await table().select("id").eq("status", "pending").lt("created_at", before).limit(10);
  await Promise.all((data ?? []).map(({ id }) => reconcileConsultation(id as string).catch(() => null)));
}

export async function availableSlots(plan: ConsultationPlanId): Promise<SlotDay[]> {
  await releaseAbandoned();
  const [settings, busy] = await Promise.all([
    getConsultationSettings(),
    table().select("starts_at, blocked_until").in("status", ["pending", "paid"]).gt("blocked_until", new Date().toISOString()),
  ]);
  if (busy.error) throw new Error(busy.error.message);
  return openSlots(plan, settings, busy.data.map((b) => ({ startsAt: b.starts_at as string, blockedUntil: b.blocked_until as string })), Date.now());
}

// --- booking and paying -----------------------------------------------------

export async function getConsultation(token: string): Promise<Consultation | null> {
  if (!TOKEN.test(token)) return null;
  const { data, error } = await table().select("*").eq("token", token).maybeSingle<Consultation>();
  if (error) throw new Error(error.message);
  return data;
}

/** A booking for its own page, checked with Cashfree first if it isn't settled yet. */
export async function checkConsultation(token: string): Promise<Consultation | null> {
  if (!TOKEN.test(token)) return null;
  // Not getConsultation: while a page renders, Next.js answers a repeated identical read
  // from memory, and the read after the check would still say "pending".
  const { data, error } = await table().select("id, status").eq("token", token).maybeSingle<Pick<Consultation, "id" | "status">>();
  if (error) throw new Error(error.message);
  if (data?.status === "pending" || data?.status === "expired") {
    await reconcileConsultation(data.id).catch((err: unknown) => console.error("[consultations] couldn't check a payment", err instanceof Error ? err.message : err));
  }
  return data ? getConsultation(token) : null;
}

export interface CheckoutSession {
  sessionId: string;
  environment: CashfreeEnvironment;
  token: string;
}

export async function bookConsultation(input: {
  plan: ConsultationPlanId; startsAt: string; name: string; email: string; phone: string; topic: string | null; ipHash: string;
  /** The customer's own unfinished booking, so changing their mind doesn't leave two times held. */
  previousToken?: string;
}): Promise<CheckoutSession> {
  const environment = await checkoutEnvironment();
  if (!environment) throw new ConsultationError("Online payment isn't available right now. Please message us on WhatsApp to book.");

  const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
  const tries = await table().select("id", { count: "exact", head: true }).eq("ip_hash", input.ipHash).gte("created_at", hourAgo).in("status", ["pending", "expired"]);
  if (tries.error) throw new Error(tries.error.message);
  if ((tries.count ?? 0) >= MAX_TRIES_PER_HOUR) throw new ConsultationError("Too many unfinished bookings. Please try again in an hour, or message us on WhatsApp.");

  const previous = input.previousToken ? await getConsultation(input.previousToken) : null;
  if (previous?.status === "pending") {
    await terminateCashfreeOrder(remoteId(previous.id)).catch(() => null);
    const status = await reconcileConsultation(previous.id).catch(() => "pending" as const);
    if (status === "paid" || status === "review") throw new ConsultationError("Your earlier payment has just gone through, so your call is already booked. Check your email for the details.");
  }

  const times = callTimes(input.startsAt, input.plan);
  if (!isOpenSlot(times.startsAt, await availableSlots(input.plan))) throw new ConsultationError("That time has just been taken. Please pick another one.");

  const id = randomUUID();
  const token = randomBytes(24).toString("base64url");
  const plan = CONSULTATION_PLANS[input.plan];
  const { data: booking, error } = await table().insert({
    id, token, plan: input.plan, amount_paise: plan.pricePaise, environment,
    name: input.name, email: input.email, phone: input.phone, topic: input.topic, ip_hash: input.ipHash,
    starts_at: times.startsAt, ends_at: times.endsAt, blocked_until: times.blockedUntil,
  }).select("*").single<Consultation>();
  if (error?.code === OVERLAP) throw new ConsultationError("That time has just been taken. Please pick another one.");
  if (error) throw new Error(error.message);

  try {
    return await openCheckout(booking);
  } catch (err) {
    // The payment page was never shown, so nobody can pay for this one.
    console.error("[consultations] couldn't open a checkout", err instanceof Error ? err.message : err);
    await table().update({ status: "expired" }).eq("id", id).eq("status", "pending");
    throw new ConsultationError("Couldn't open the payment page. Please try again.");
  }
}

async function openCheckout(booking: Consultation): Promise<CheckoutSession> {
  const order = await createCashfreeOrder({
    orderId: remoteId(booking.id),
    idempotencyKey: booking.id,
    amount: booking.amount_paise / 100,
    currency: booking.currency,
    customerId: booking.id,
    customerPhone: booking.phone,
    customerEmail: booking.email,
    returnUrl: siteUrl + bookingPath(booking.token),
    notifyUrl: `${siteUrl}/api/webhooks/cashfree`,
    expiresAt: new Date(Date.parse(booking.created_at) + CHECKOUT_MINUTES * 60_000).toISOString(),
  });
  if (order.order_status !== "ACTIVE") throw new Error(`Cashfree order is ${order.order_status}`);
  return { sessionId: order.payment_session_id, environment: booking.environment, token: booking.token };
}

/** Back to the payment page of a booking that is still being held. */
export async function resumeCheckout(token: string): Promise<CheckoutSession> {
  const booking = await getConsultation(token);
  if (booking?.status !== "pending") throw new ConsultationError("This booking can't be paid for any more. Please refresh the page.");
  const order = await getCashfreeOrder(remoteId(booking.id)).catch(() => null);
  if (order?.order_status !== "ACTIVE") throw new ConsultationError("This payment page has closed. Please refresh the page to see your booking.");
  return { sessionId: order.payment_session_id, environment: booking.environment, token };
}

/** Asks Cashfree about a booking and confirms it if it's paid. Safe to repeat. */
export async function reconcileConsultation(id: string): Promise<ConsultationStatus | null> {
  if (!ORDER_ID.test(id)) return null;
  const { data: booking, error } = await table().select("*").eq("id", id).maybeSingle<Consultation>();
  if (error) throw new Error(error.message);
  // An expired one is still checked: Cashfree can settle a payment just after we gave the time away.
  if (!booking || (booking.status !== "pending" && booking.status !== "expired")) return booking?.status ?? null;
  if ((await checkoutEnvironment()) !== booking.environment) throw new Error("This payment belongs to a different Cashfree environment.");

  let order: CashfreeOrder;
  try {
    order = await getCashfreeOrder(remoteId(id));
  } catch (err) {
    // Never reached Cashfree, so nobody can have paid it.
    const missing = err instanceof Error && err.message.includes("(404)");
    if (!missing || Date.now() - Date.parse(booking.created_at) < 2 * 60_000) throw err;
    return expire(id);
  }
  if (isCashfreeOrderPaid(order, { orderId: remoteId(id), amount: booking.amount_paise / 100, currency: booking.currency })) {
    return withPaymentAlert({
      reference: `consultation:${id}`,
      item: `${CONSULTATION_PLANS[booking.plan].name} (${CONSULTATION_PLANS[booking.plan].minutes} minutes)`,
      amountMinor: booking.amount_paise,
      currency: booking.currency,
      payer: { name: booking.name, email: booking.email, phone: booking.phone },
      details: [
        `Call: ${callTimeLabel(booking.starts_at)}`,
        ...(booking.topic ? [`They want to talk about: ${booking.topic}`] : []),
        ...(booking.environment === "sandbox" ? ["Test payment"] : []),
      ],
      adminPath: "/admin/consultations",
    }, () => confirm(booking));
  }
  if (order.order_status === "PAID") throw new Error("The verified payment doesn't match the booking.");
  return ["EXPIRED", "TERMINATED"].includes(order.order_status) ? expire(id) : booking.status;
}

async function currentStatus(id: string): Promise<ConsultationStatus> {
  const { data, error } = await table().select("status").eq("id", id).single<{ status: ConsultationStatus }>();
  if (error) throw new Error(error.message);
  return data.status;
}

async function expire(id: string): Promise<ConsultationStatus> {
  const { data, error } = await table().update({ status: "expired" }).eq("id", id).eq("status", "pending").select("id");
  if (error) throw new Error(error.message);
  return data.length ? "expired" : currentStatus(id);
}

async function confirm(booking: Consultation): Promise<ConsultationStatus> {
  const { meetLink } = await getConsultationSettings().catch(() => ({ meetLink: null }));
  // Whoever changes the row sends the email, so a webhook and a returning browser don't both do it.
  const settle = async (from: ConsultationStatus, to: ConsultationStatus) => {
    const { data, error } = await table()
      .update({ status: to, paid_at: new Date().toISOString(), meet_link: meetLink })
      .eq("id", booking.id).eq("status", from).select("*").maybeSingle<Consultation>();
    if (error) throw new Error(error.message);
    return data;
  };
  const paid = await settle("pending", "paid");
  if (paid) {
    await tellCustomer(paid, "Your call is booked", "Your payment came through and your call is booked. We’re looking forward to it.");
    return "paid";
  }
  const late = await settle("expired", "review");
  if (late) {
    await tellCustomer(late, "Let’s pick a new time", "Your payment came through after we had to release your time. We’ll contact you to agree a new one, or refund you if none suits. The time you chose was:");
    return "review";
  }
  return currentStatus(booking.id);
}

function tellCustomer(booking: Consultation, subject: string, intro: string): Promise<void> {
  return sendConsultationEmail({
    to: booking.email,
    name: booking.name,
    subject,
    intro,
    planName: `${CONSULTATION_PLANS[booking.plan].name}, ${CONSULTATION_PLANS[booking.plan].minutes} minutes`,
    when: callTimeLabel(booking.starts_at),
    meetLink: booking.status === "review" ? null : booking.meet_link,
    bookingUrl: siteUrl + bookingPath(booking.token),
    whatsappUrl: consultationWhatsAppUrl(booking),
  }).catch((err: unknown) => console.error("[consultations] couldn't email the customer", err instanceof Error ? err.message : err));
}

export function consultationWhatsAppUrl(booking: Consultation): string {
  const text = `Hi, this is ${booking.name}. It's about my EveryMoment call on ${callTimeLabel(booking.starts_at)}.`;
  return `https://wa.me/${WIZARD_LEAD_NOTIFICATION.whatsappDigits}?text=${encodeURIComponent(text)}`;
}

// --- owner ------------------------------------------------------------------

export async function listConsultations(): Promise<Consultation[]> {
  const { data, error } = await table().select("*").in("status", ["paid", "review", "completed", "cancelled"]).order("starts_at", { ascending: false }).limit(200);
  if (error) throw new Error(error.message);
  return data as Consultation[];
}

/** Moves a call or changes its link, and emails the customer. Also settles one that was paid too late. */
export async function rescheduleConsultation(id: string, startsAt: string, meetLink: string | null): Promise<void> {
  const { data: booking, error } = await table().select("*").eq("id", id).in("status", ["paid", "review"]).maybeSingle<Consultation>();
  if (error) throw new Error(error.message);
  if (!booking) throw new ConsultationError("Only a booked call can be changed.");
  const times = callTimes(startsAt, booking.plan);
  const saved = await table()
    .update({ status: "paid", starts_at: times.startsAt, ends_at: times.endsAt, blocked_until: times.blockedUntil, meet_link: meetLink })
    .eq("id", id).in("status", ["paid", "review"]).select("*").single<Consultation>();
  if (saved.error?.code === OVERLAP) throw new ConsultationError("You already have a call at that time.");
  if (saved.error) throw new Error(saved.error.message);
  await tellCustomer(saved.data, "Your call has been updated", "Here are the latest details of your call.");
}

/** Refunds are made in Cashfree; cancelling here only frees the time. */
export async function closeConsultation(id: string, status: "completed" | "cancelled"): Promise<void> {
  const { error } = await table().update({ status }).eq("id", id).in("status", ["paid", "review"]);
  if (error) throw new Error(error.message);
}
