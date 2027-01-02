import "server-only";
import { Resend } from "resend";

import { PAYMENT_ALERT_EMAIL, SITE_NAME, SITE_URL, WIZARD_LEAD_NOTIFICATION } from "@/lib/constants";
import { buildLeadOutreachWhatsAppUrl } from "@/lib/whatsapp";

/**
 * Thin wrapper around Resend for transactional email (inquiry
 * notifications, RSVP confirmations). Every function here is a no-op
 * (logs and returns) when RESEND_API_KEY isn't set, so the app works
 * identically without it configured — email is an enhancement, never a
 * hard dependency for a Server Action to succeed.
 *
 * Deliverability note: landing in the inbox instead of spam is mostly
 * about sender domain verification (SPF/DKIM/DMARC records), not the
 * provider. Resend's onboarding domain (onboarding@resend.dev) works
 * for testing but is more likely to get filtered; verify your own
 * domain in the Resend dashboard and set RESEND_FROM_EMAIL to an
 * address on it (e.g. notifications@krushnawebworks.com) before relying
 * on this for real guest-facing email. See README for the full setup.
 */

function getClient(): Resend | null {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return null;
  return new Resend(apiKey);
}

function getFromAddress(): string {
  return process.env.RESEND_FROM_EMAIL || `${SITE_NAME} <onboarding@resend.dev>`;
}

interface SendEmailParams {
  to: string | string[];
  subject: string;
  html: string;
}

async function sendEmail({ to, subject, html }: SendEmailParams): Promise<void> {
  const client = getClient();
  if (!client) {
    console.info(`[email skipped — RESEND_API_KEY not set] to=${to} subject="${subject}"`);
    return;
  }

  const { error } = await client.emails.send({
    from: getFromAddress(),
    to,
    subject,
    html,
  });

  if (error) {
    // Email failures should never break the Server Action that
    // triggered them (an inquiry/RSVP is already saved in the DB by
    // this point) — log and move on rather than throwing.
    console.error(`Failed to send email to ${to}:`, error);
  }
}

/**
 * Notifies the admin (ADMIN_NOTIFICATION_EMAIL, falling back to the
 * platform's own email) of a new inquiry — submitted either via the
 * public Contact Us page or the site-wide support widget's "leave your
 * details" form (features/support/support-chat-widget.tsx). Both share
 * the same `inquiries` table/pipeline; the widget is effectively a
 * second entry point into it, framed as "someone had trouble and
 * reached out" rather than a general question.
 */
export async function sendInquiryNotification(input: {
  name: string;
  email: string;
  phone?: string;
  message: string;
}): Promise<void> {
  const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL || "krushnawebworks@gmail.com";

  await sendEmail({
    to: adminEmail,
    subject: `New inquiry from ${input.name} — ${SITE_NAME}`,
    html: `
      <p><strong>${escapeHtml(input.name)}</strong> (${escapeHtml(input.email)}${input.phone ? `, ${escapeHtml(input.phone)}` : ""}) sent a message:</p>
      <blockquote style="border-left:3px solid #ff6b57;margin:0;padding-left:12px;color:#333;">
        ${escapeHtml(input.message).replace(/\n/g, "<br />")}
      </blockquote>
      <p style="color:#888;font-size:12px;">Reply directly to this guest at ${escapeHtml(input.email)}, or view it in /admin/inquiries.</p>
    `,
  });
}

/** Confirms a guest's RSVP to their own email, when they provided one. */
export async function sendRsvpConfirmation(input: {
  guestEmail: string;
  guestName: string;
  honoreeName: string;
  eventTitle: string;
  coming: "coming" | "maybe" | "not_coming";
  eventUrl: string;
}): Promise<void> {
  const comingLabel =
    input.coming === "coming" ? "joyfully accepted" : input.coming === "maybe" ? "marked as maybe" : "regretfully declined";

  await sendEmail({
    to: input.guestEmail,
    subject: `Your RSVP for ${input.honoreeName}'s ${input.eventTitle}`,
    html: `
      <p>Hi ${escapeHtml(input.guestName)},</p>
      <p>This confirms your RSVP has been recorded — you ${comingLabel}.</p>
      <p>You can revisit your invitation anytime to update your response: <a href="${input.eventUrl}">${input.eventUrl}</a></p>
      <p style="color:#888;font-size:12px;">Sent by ${SITE_NAME}.</p>
    `,
  });
}

/**
 * Notifies the owner (ADMIN_NOTIFICATION_EMAIL, falling back to the
 * platform's own email) when a client requests a custom domain from
 * the admin dashboard's FAQ chatbot (features/admin/support/faq-chatbot.tsx).
 * The request is also saved to the `inquiries` table via createInquiry
 * so it shows up in /admin/inquiries even if this email doesn't land —
 * see features/admin/support/actions.ts.
 */
export async function sendCustomDomainRequestNotification(input: {
  adminName: string;
  adminEmail: string;
  eventSlug: string;
  domain: string;
  notes: string;
}): Promise<void> {
  const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL || "krushnawebworks@gmail.com";

  await sendEmail({
    to: adminEmail,
    subject: `Custom domain request from ${input.adminName} (${input.eventSlug})`,
    html: `
      <p><strong>${escapeHtml(input.adminName)}</strong> (${escapeHtml(input.adminEmail)}) requested a custom domain
      for their event (<code>${escapeHtml(input.eventSlug)}</code>):</p>
      <p style="font-size:16px;"><strong>${escapeHtml(input.domain)}</strong></p>
      ${input.notes ? `<blockquote style="border-left:3px solid #ff6b57;margin:0;padding-left:12px;color:#333;">${escapeHtml(input.notes).replace(/\n/g, "<br />")}</blockquote>` : ""}
      <p style="color:#888;font-size:12px;">Reply directly to ${escapeHtml(input.adminEmail)}, or view it in /admin/inquiries.</p>
    `,
  });
}

/**
 * Notifies the admin (ADMIN_NOTIFICATION_EMAIL, falling back to the
 * platform's own email) whenever someone submits an "I've paid"
 * confirmation on /pay or the wizard's QR fallback (see
 * features/pay/actions.ts's submitPaymentAction). This is the only
 * signal the admin gets for a QR/UPI payment — there's no webhook the
 * way Stripe/Razorpay checkout has — so it doubles as their receipt
 * notification / to-do to verify the payment in /admin/payments.
 */
export async function sendPaymentSubmissionNotification(input: {
  payerName: string;
  payerEmail: string | null;
  payerPhone: string | null;
  amount: number;
  purpose: string | null;
  referenceNote: string | null;
}): Promise<void> {
  const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL || "krushnawebworks@gmail.com";

  await sendEmail({
    to: [...new Set([PAYMENT_ALERT_EMAIL, adminEmail])],
    subject: `Payment confirmation from ${input.payerName} — ₹${input.amount.toFixed(2)}`,
    html: `
      <p><strong>${escapeHtml(input.payerName)}</strong> says they've made a payment of
      <strong>₹${input.amount.toFixed(2)}</strong>${input.purpose ? ` for ${escapeHtml(input.purpose)}` : ""}.</p>
      <ul style="padding-left:18px;color:#333;">
        ${input.payerEmail ? `<li>Email: ${escapeHtml(input.payerEmail)}</li>` : ""}
        ${input.payerPhone ? `<li>Phone: ${escapeHtml(input.payerPhone)}</li>` : ""}
        ${input.referenceNote ? `<li>Reference / UTR: ${escapeHtml(input.referenceNote)}</li>` : ""}
      </ul>
      <p style="color:#888;font-size:12px;">Verify and mark this confirmed or rejected in /admin/payments.</p>
    `,
  });
}

/**
 * Notifies an event's admin(s) — the client host and/or the owner, see
 * services/admin-notifications.ts's getAdminsToNotifyForEvent — when a
 * guest submits an RSVP. Sent to the admin's own account email (not the
 * fixed ADMIN_NOTIFICATION_EMAIL like the functions above), since this
 * is meant to reach the actual event host, not just the platform
 * owner's inbox. Paired with an in-app admin_notifications row created
 * alongside this — see features/rsvp/actions.ts.
 */
export async function sendRsvpSubmittedNotification(input: {
  adminEmail: string;
  guestName: string;
  honoreeName: string;
  eventTitle: string;
  coming: "coming" | "maybe" | "not_coming";
  adminDashboardUrl: string;
}): Promise<void> {
  const comingLabel =
    input.coming === "coming" ? "is coming" : input.coming === "maybe" ? "might come" : "can't make it";

  await sendEmail({
    to: input.adminEmail,
    subject: `RSVP: ${input.guestName} ${comingLabel} — ${input.honoreeName}'s ${input.eventTitle}`,
    html: `
      <p><strong>${escapeHtml(input.guestName)}</strong> just submitted an RSVP and ${comingLabel}.</p>
      <p style="color:#888;font-size:12px;">View the full guest list at <a href="${input.adminDashboardUrl}">${input.adminDashboardUrl}</a>.</p>
    `,
  });
}

/**
 * Notifies a Custom Form's chosen notify_email address of a new
 * response, if `notifyOnSubmit` is on (see features/forms/actions.ts's
 * submitCustomFormResponseAction). `dashboardUrl` is only usable if the
 * builder has created an account and claimed the form — included
 * regardless since it's harmless to show either way (a bare login wall
 * for someone who hasn't signed up yet).
 */
export async function sendCustomFormSubmissionNotification(input: {
  to: string;
  formTitle: string;
  responsePreview: { label: string; value: string }[];
  dashboardUrl: string;
}): Promise<void> {
  const previewRows = input.responsePreview
    .slice(0, 6)
    .map(
      (row) =>
        `<tr><td style="padding:4px 12px 4px 0;color:#888;">${escapeHtml(row.label)}</td><td style="padding:4px 0;">${escapeHtml(row.value)}</td></tr>`,
    )
    .join("");

  await sendEmail({
    to: input.to,
    subject: `New response — ${input.formTitle}`,
    html: `
      <p>You've got a new response on <strong>${escapeHtml(input.formTitle)}</strong>.</p>
      ${previewRows ? `<table style="border-collapse:collapse;font-size:13px;">${previewRows}</table>` : ""}
      <p style="color:#888;font-size:12px;">View every response at <a href="${input.dashboardUrl}">${input.dashboardUrl}</a>.</p>
    `,
  });
}

/**
 * The one-time code a client must enter to confirm permanently deleting
 * their own account/event (task #71) — see
 * features/admin/delete-account/actions.ts. Deliberately blunt/urgent
 * copy since this is the last checkpoint before an irreversible action.
 */
/**
 * Tells someone who already has a dashboard login that they've been
 * given access to another event (features/admin/team/actions.ts). Their
 * password is unchanged, so there's no link to set one — just where to
 * find the new event.
 */
export async function sendTeamAccessGrantedNotification(input: {
  to: string;
  name: string;
  eventName: string;
  addedBy: string;
  dashboardUrl: string;
}): Promise<void> {
  await sendEmail({
    to: input.to,
    subject: `You've been added to ${input.eventName} — ${SITE_NAME}`,
    html: `
      <p>Hi ${escapeHtml(input.name)},</p>
      <p><strong>${escapeHtml(input.addedBy)}</strong> has given you access to <strong>${escapeHtml(input.eventName)}</strong> on ${SITE_NAME}.</p>
      <p>Sign in with your usual email and password at <a href="${escapeHtml(input.dashboardUrl)}">${escapeHtml(input.dashboardUrl)}</a>, then choose <strong>Switch event</strong> to open it. Your other events and your password haven't changed.</p>
      <p style="color:#888;font-size:12px;">If you weren't expecting this, you can ignore it or ask ${escapeHtml(input.addedBy)} to remove you.</p>
    `,
  });
}

export async function sendAccountDeletionCode(input: {
  to: string;
  code: string;
  eventTitle: string;
  minutesValid: number;
}): Promise<void> {
  await sendEmail({
    to: input.to,
    subject: `Your account deletion code — ${SITE_NAME}`,
    html: `
      <p>Someone (hopefully you) requested to permanently delete your ${SITE_NAME} account and everything in <strong>${escapeHtml(input.eventTitle)}</strong> — every guest, RSVP, photo, video, and message.</p>
      <p style="font-size:28px;font-weight:700;letter-spacing:4px;margin:20px 0;">${escapeHtml(input.code)}</p>
      <p>Enter this code on the Delete Account page to confirm. It expires in ${input.minutesValid} minutes.</p>
      <p style="color:#888;font-size:12px;">If you didn't request this, ignore this email — nothing will be deleted without the code.</p>
    `,
  });
}

/**
 * Notifies Krushna Web Works (WIZARD_LEAD_NOTIFICATION.email, a fixed
 * inbox — see that constant's doc comment) whenever a would-be host
 * reaches the self-serve wizard's "Create Account" step but doesn't make
 * it through cleanly — either the signup call itself errored, or they
 * typed something in and left without submitting (see
 * services/wizard-leads.ts's recordWizardAccountLead, the single call
 * site for this). Includes a one-tap "Message them on WhatsApp" link
 * when a phone number was captured, since there's no WhatsApp Business
 * API wired into this app to send that message automatically.
 */
export async function sendWizardAccountLeadNotification(input: {
  name: string | null;
  email: string | null;
  phone: string | null;
  reason: "error" | "abandoned";
  errorMessage: string | null;
  eventTitle: string | null;
}): Promise<void> {
  const whatsappUrl = buildLeadOutreachWhatsAppUrl(input.name, input.phone);
  const headline =
    input.reason === "error"
      ? "hit an error while creating their account"
      : "started creating an account but didn't finish";

  await sendEmail({
    to: WIZARD_LEAD_NOTIFICATION.email,
    subject: `Signup drop-off: ${input.name || input.email || "a visitor"} — ${SITE_NAME}`,
    html: `
      <p><strong>${escapeHtml(input.name || "Someone")}</strong> ${headline} on ${SITE_NAME}'s self-serve wizard.</p>
      <ul style="padding-left:18px;color:#333;">
        ${input.email ? `<li>Email: ${escapeHtml(input.email)}</li>` : "<li>Email: not captured</li>"}
        ${input.phone ? `<li>Phone: ${escapeHtml(input.phone)}</li>` : "<li>Phone: not captured</li>"}
        ${input.eventTitle ? `<li>Event in progress: ${escapeHtml(input.eventTitle)}</li>` : ""}
        ${input.errorMessage ? `<li>Error: ${escapeHtml(input.errorMessage)}</li>` : ""}
      </ul>
      ${
        whatsappUrl
          ? `<p><a href="${whatsappUrl}" style="display:inline-block;background:#ff6b57;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none;font-weight:600;">Message them on WhatsApp</a></p>`
          : `<p style="color:#888;font-size:12px;">No phone number was captured, so there's no WhatsApp link — email is the only follow-up channel for this one.</p>`
      }
    `,
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * A wedding's team email (features/admin/team/actions.ts, weddings only): someone was added to the couple's
 * wedding with full or reviewer access. `invite` carries a one-time link to set their password; `password` means
 * the person who added them shares the password themselves (it is never in the email); `existing` is an account
 * that already signs in. Returns whether Resend took it, so the caller can fall back to Supabase's own email.
 */
export async function sendWeddingTeamEmail(input: {
  to: string;
  name: string;
  weddingName: string;
  addedBy: string;
  fullAccess: boolean;
  kind: "invite" | "password" | "existing";
  /** The one-time set-password link (invite), else the sign-in page. */
  actionUrl: string;
  /** Where the wedding is run from once signed in. */
  weddingUrl: string;
}): Promise<boolean> {
  const client = getClient();
  if (!client) return false;
  const wedding = escapeHtml(input.weddingName);
  const addedBy = escapeHtml(input.addedBy);
  const access = input.fullAccess
    ? "the same access they have: edit the wedding invitation, manage guests and RSVPs, send invites, and approve photos and memories"
    : "access to see RSVPs and approve guests’ photos and memories";
  const step = {
    invite: { button: "Accept & set your password", text: "Tap the button to choose your password. The link works once — if it has expired, ask " + addedBy + " to add you again." },
    password: { button: "Sign in", text: `Sign in with this email address and the password ${addedBy} shared with you.` },
    existing: { button: "Sign in", text: "Sign in with your usual email and password. Your other events and your password haven’t changed." },
  }[input.kind];
  try {
    const { error } = await client.emails.send({
      from: getFromAddress(),
      to: input.to,
      subject: `${input.addedBy} added you to ${input.weddingName}’s wedding — ${SITE_NAME}`,
      html: `
        <div style="max-width:520px;margin:0 auto;font-family:Georgia,serif;color:#2b211b;">
          <p style="font-size:12px;letter-spacing:3px;text-transform:uppercase;color:#8c1b27;">Wedding team</p>
          <h1 style="font-weight:normal;font-size:26px;margin:4px 0 16px;">${wedding}</h1>
          <p>Hi ${escapeHtml(input.name)},</p>
          <p><strong>${addedBy}</strong> added you to the wedding team on ${SITE_NAME}. You now have ${access}.</p>
          <p>${step.text}</p>
          <p style="margin:24px 0;"><a href="${escapeHtml(input.actionUrl)}" style="display:inline-block;background:#70252b;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:600;font-family:Arial,sans-serif;">${step.button}</a></p>
          <p>Once you’re signed in, the wedding is here: <a href="${escapeHtml(input.weddingUrl)}" style="color:#70252b;">${escapeHtml(input.weddingUrl)}</a></p>
          <p style="color:#888;font-size:12px;">If you weren’t expecting this, you can ignore it or ask ${addedBy} to remove you.</p>
        </div>
      `,
    });
    return !error;
  } catch {
    return false;
  }
}

/**
 * Tells the couple who bought a wedding design that someone else (EveryMoment, or a member of their team) added a
 * person to their wedding team, so nobody gets into their wedding without them knowing. Never throws.
 */
export async function sendWeddingTeamAddedNotice(input: {
  to: string;
  weddingName: string;
  addedBy: string;
  memberName: string;
  memberEmail: string;
  fullAccess: boolean;
  /** The couple's own wedding page, where "Add family & team" opens the team to remove someone. */
  weddingUrl: string;
}): Promise<boolean> {
  const client = getClient();
  if (!client) return false;
  const addedBy = escapeHtml(input.addedBy);
  const member = escapeHtml(input.memberName);
  const access = input.fullAccess
    ? "full access, the same as yours: they can edit the invitation, manage guests and RSVPs, send invites, and approve photos and memories"
    : "limited access: they can see RSVPs and approve guests’ photos and memories";
  try {
    const { error } = await client.emails.send({
      from: getFromAddress(),
      to: input.to,
      subject: `${input.addedBy} added ${input.memberName} to your wedding team — ${SITE_NAME}`,
      html: `
        <div style="max-width:520px;margin:0 auto;font-family:Georgia,serif;color:#2b211b;">
          <p style="font-size:12px;letter-spacing:3px;text-transform:uppercase;color:#8c1b27;">Wedding team</p>
          <h1 style="font-weight:normal;font-size:26px;margin:4px 0 16px;">${escapeHtml(input.weddingName)}</h1>
          <p><strong>${addedBy}</strong> added <strong>${member}</strong> (${escapeHtml(input.memberEmail)}) to your wedding team on ${SITE_NAME}.</p>
          <p>They have ${access}.</p>
          <p>If you don’t know them or didn’t ask for this, open your wedding, tap <strong>Add family &amp; team</strong>, and remove them.</p>
          <p style="margin:24px 0;"><a href="${escapeHtml(input.weddingUrl)}" style="display:inline-block;background:#70252b;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:600;font-family:Arial,sans-serif;">Open your wedding</a></p>
        </div>
      `,
    });
    return !error;
  } catch {
    return false;
  }
}

/**
 * Notifies the platform (ADMIN_NOTIFICATION_EMAIL, falling back to the platform's own email) when a couple who
 * bought a wedding design, or someone on their team, adds a person to that wedding's team.
 */
export async function sendWeddingTeamAdminNotification(input: {
  weddingName: string;
  addedByName: string;
  addedByEmail: string | null;
  memberName: string;
  memberEmail: string;
  fullAccess: boolean;
  byCouple: boolean;
}): Promise<void> {
  const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL || "krushnawebworks@gmail.com";
  const by = `${escapeHtml(input.addedByName)}${input.addedByEmail ? ` (${escapeHtml(input.addedByEmail)})` : ""}`;

  await sendEmail({
    to: adminEmail,
    subject: `Wedding team: ${input.memberName} added to ${input.weddingName}’s wedding`,
    html: `
      <p><strong>${by}</strong>${input.byCouple ? ", who bought this wedding," : ", from the couple’s team,"} added a member to
      <strong>${escapeHtml(input.weddingName)}</strong>’s wedding.</p>
      <ul style="padding-left:18px;color:#333;">
        <li>Member: ${escapeHtml(input.memberName)} (${escapeHtml(input.memberEmail)})</li>
        <li>Access: ${input.fullAccess ? "Full access" : "Limited (RSVPs and memories)"}</li>
      </ul>
      <p style="color:#888;font-size:12px;">See every member in /admin/members.</p>
    `,
  });
}

/** Returns a delivery result so the owner can fall back to sharing the link. */
export async function sendClientEventInvitation(to: string, eventTitle: string, url: string): Promise<boolean> {
  const client = getClient();
  if (!client) return false;
  try {
    const { error } = await client.emails.send({
      from: getFromAddress(),
      to,
      subject: "Your EveryMoment event editing invitation",
      html: `<p>You’ve been invited to edit <strong>${escapeHtml(eventTitle)}</strong> on EveryMoment.</p>
        <p><a href="${escapeHtml(url)}">Accept editing invitation</a></p>
        <p>Verify this email address with a sign-in code. This invitation expires in 24 hours and can be accepted once.</p>`,
    });
    return !error;
  } catch {
    return false;
  }
}

/**
 * Tells a company and the platform owner that its Event Mailer sending was
 * paused (services/mailer/delivery-events.ts). Goes through the platform's
 * own Resend account, not the shared Mailer one.
 */
export async function sendMailerPausedNotification(input: { companyEmail: string | null; message: string }): Promise<void> {
  const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL || "krushnawebworks@gmail.com";
  if (input.companyEmail) {
    await sendEmail({ to: input.companyEmail, subject: `Event Mailer sending is paused — ${SITE_NAME}`, html: `<p>${escapeHtml(input.message)}</p>` });
  }
  await sendEmail({
    to: adminEmail,
    subject: `Event Mailer paused ${input.companyEmail ?? "a company"}`,
    html: `<p><strong>${escapeHtml(input.companyEmail ?? "Unknown account")}</strong> was told:</p><p>${escapeHtml(input.message)}</p><p>Review it in /admin/mailer-plans.</p>`,
  });
}

/** Event Mailer plan emails to a company (services/mailer/plan-orders.ts): payment received, plan ending. */
export async function sendMailerPlanNotification(input: { to: string | null; subject: string; message: string }): Promise<void> {
  if (input.to) await sendEmail({ to: input.to, subject: `${input.subject} — ${SITE_NAME}`, html: `<p>${escapeHtml(input.message)}</p>` });
}

/** "₹99" / "$15.00" from the smallest currency unit. */
function formatAmount(amountMinor: number, currency: string): string {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency, minimumFractionDigits: amountMinor % 100 ? 2 : 0 }).format(amountMinor / 100);
}

/** Tells the platform owner that a customer has paid (services/payment-alerts.ts). Returns whether Resend took it, so it can be retried. */
export async function sendPaymentAlertEmail(input: {
  reference: string;
  item: string;
  amountMinor: number;
  currency: string;
  payerName: string | null;
  payerEmail: string | null;
  payerPhone: string | null;
  details: string[];
  adminPath: string | null;
  /** Something the owner has to look at. */
  note: string | null;
}): Promise<boolean> {
  const client = getClient();
  if (!client) {
    console.info(`[email skipped — RESEND_API_KEY not set] payment alert ${input.reference}`);
    return false;
  }
  const amount = formatAmount(input.amountMinor, input.currency);
  const rows: [string, string | null][] = [
    ["For", input.item],
    ["Name", input.payerName],
    ["Email", input.payerEmail],
    ["Phone", input.payerPhone],
    ["Reference", input.reference],
  ];
  const adminUrl = input.adminPath ? `${SITE_URL.replace(/\/$/, "")}${input.adminPath}` : null;
  try {
    const { error } = await client.emails.send(
      {
        from: getFromAddress(),
        to: PAYMENT_ALERT_EMAIL,
        ...(input.payerEmail ? { replyTo: input.payerEmail } : {}),
        subject: `${input.note ? "Check this payment" : "Payment received"}: ${amount} for ${input.item}`,
        html: `
          <p style="font-size:20px;"><strong>${escapeHtml(amount)}</strong> received on ${SITE_NAME}.</p>
          ${input.note ? `<p style="background:#fff4e5;padding:10px 12px;border-radius:8px;"><strong>${escapeHtml(input.note)}</strong></p>` : ""}
          <table style="border-collapse:collapse;font-size:14px;">
            ${rows.filter(([, value]) => value).map(([label, value]) => `<tr><td style="padding:4px 16px 4px 0;color:#777;">${label}</td><td style="padding:4px 0;">${escapeHtml(value!)}</td></tr>`).join("")}
          </table>
          ${input.details.length ? `<ul style="padding-left:18px;color:#333;">${input.details.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>` : ""}
          ${adminUrl ? `<p><a href="${escapeHtml(adminUrl)}">Open it in the dashboard</a></p>` : ""}
        `,
      },
      // A retry after an unclear failure can't deliver the same alert twice.
      { idempotencyKey: `payment-alert/${input.reference}` },
    );
    if (error) console.error(`Failed to send payment alert ${input.reference}:`, error);
    return !error;
  } catch (err) {
    console.error(`Failed to send payment alert ${input.reference}:`, err instanceof Error ? err.message : err);
    return false;
  }
}

/** A consultation's customer: booked, or its time or link changed (services/consultations.ts). */
export async function sendConsultationEmail(input: {
  to: string;
  name: string;
  subject: string;
  intro: string;
  planName: string;
  when: string;
  /** null until the owner has added one. */
  meetLink: string | null;
  bookingUrl: string;
  whatsappUrl: string;
}): Promise<void> {
  await sendEmail({
    to: input.to,
    subject: `${input.subject} — ${SITE_NAME}`,
    html: `
      <p>Hi ${escapeHtml(input.name)},</p>
      <p>${escapeHtml(input.intro)}</p>
      <p><strong>${escapeHtml(input.planName)}</strong><br />${escapeHtml(input.when)}</p>
      ${
        input.meetLink
          ? `<p><a href="${escapeHtml(input.meetLink)}" style="display:inline-block;background:#272257;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:600;">Join on Google Meet</a><br /><span style="color:#777;font-size:12px;">${escapeHtml(input.meetLink)}</span></p>`
          : "<p>We’ll email your Google Meet link before the call.</p>"
      }
      <p><a href="${escapeHtml(input.bookingUrl)}">View your booking</a> or <a href="${escapeHtml(input.whatsappUrl)}">message us on WhatsApp</a> if you need another time.</p>
    `,
  });
}

/** A paid AI wedding reel: the link is the customer's only way back to it (services/ai-wedding-reels.ts). */
export async function sendReelOrderEmail(input: { to: string; name: string; reelTitle: string; orderUrl: string; editDays: number }): Promise<void> {
  await sendEmail({
    to: input.to,
    subject: `Your wedding reel is ready to download — ${SITE_NAME}`,
    html: `
      <p>Hi ${escapeHtml(input.name)},</p>
      <p>Thank you. Your payment came through for the <strong>${escapeHtml(input.reelTitle)}</strong> reel.</p>
      <p><a href="${escapeHtml(input.orderUrl)}" style="display:inline-block;background:#272257;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:600;">Open your reel</a></p>
      <p>Download it from there whenever you like. You can change the names, dates and venues for ${input.editDays} days. Keep this email, and share the video rather than this link: anyone with the link can edit your reel.</p>
    `,
  });
}
