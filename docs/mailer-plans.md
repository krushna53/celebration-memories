# Event Mailer plans and EveryMoment sending

| Plan | Price / month | Contacts | Emails / month | Sends through |
|---|---|---|---|---|
| Free | ₹0 | 50 | 50 | EveryMoment's shared Resend account |
| Team | ₹399 | 250 | 1,000 | Shared |
| Business | ₹699 | 500 | 3,000 | Shared |
| Premium (off sale for now) | ₹999 | 2,000 | 50,000 | The company's own Resend account, which it pays for |

The numbers live in `lib/mailer/plans.ts`.

## Switching it on

1. Create a Resend account just for this, with a **Full access** API key. Resend's
   plan limits how many domains it holds, and each company uses one.
2. Set `MAILER_SHARED_RESEND_API_KEY` on the server. The Mailer must be in live
   mode with `MAILER_EMAIL_CONFIG_STORE=firestore`.
3. In that Resend account, open Webhooks and add `https://<your site>/api/webhooks/resend-mailer`
   for `email.bounced`, `email.complained` and `email.suppressed`. Put its signing
   secret in `MAILER_SHARED_RESEND_WEBHOOK_SECRET`. Without it nothing below under
   "Bounces" happens.
4. Companies pay online (below), or you assign plans at `/admin/mailer-plans`. A company without one is treated as Free.
5. Then set `MAILER_PLAN_LIMITS=on`. Until then only shared sending is limited.

## How it works

- **Domains:** all companies' domains are verified in one Resend account, so the
  app itself decides who may send from which. `mailerSharedDomains/{domain}` has
  one owner, and nothing is sent unless the sender owns it and it's verified
  (`services/mailer-email-config/shared-sending.ts`).
- **Counting:** emails are counted before sending, in a transaction, and failures
  are given back (`services/mailer/plan-usage.ts`). Months follow India time.
- **Over the limit:** a campaign is refused whole and stays a draft. Automatic
  emails send what fits and log the rest as failed.
- **Premium:** shared sending is capped at 3,000 emails a month for every plan,
  so a Premium company can keep going until its own Resend account is ready.

## Paying online

Companies pay under Plan & usage with Cashfree, using the credentials in `/admin/billing`.

- One payment is one month. The same plan is extended from
  its end; another plan starts now and the days left are converted by price.
- A reminder email goes out 3 days before the end, from the `mailer-automations` job.
  3 days after the end the company is on Free. Nothing is deleted: with limits on, it
  can't add contacts or send more than Free allows.
- A plan is given only after asking Cashfree about the order (`services/mailer/plan-orders.ts`),
  when the company comes back or through `/api/webhooks/cashfree`.
- A plan set by hand at `/admin/mailer-plans` never ends, and that company can't pay
  online until you set it to Free. A payment that arrives anyway shows as "Needs you".
- Cashfree test mode works only in development; the real site needs production credentials.
- Payments stay in `mailerPlanOrders` when a company deletes its account, without the
  phone number.

Tests: `node --test tests/mailer-checkout.cjs`.

## Automatic monthly payments

Companies can approve monthly payments by UPI Autopay or card (Cashfree Subscriptions).
Off until `MAILER_AUTOPAY=on`. Before switching it on:

1. Ask Cashfree to enable **Subscriptions** for the merchant account, with UPI and card.
2. In the Cashfree dashboard, add `https://<your site>/api/webhooks/cashfree` as the
   webhook for the subscription events (status changed, auth status, payment success,
   payment failed, payment cancelled). Without it the half-hourly job still notices, hours later.
3. Try it with Cashfree test credentials in development first, above all that the first
   month's price is accepted as the set-up payment and isn't refunded.

How it works (`services/mailer/plan-autopay.ts`, rules in `lib/mailer/autopay.ts`):

- **First payment:** the month's price is taken while approving, and the monthly charges
  start the day before that month ends. With 7 or more paid days left on the same plan,
  only ₹1 is taken, which Cashfree refunds. Charges never fall after the 28th.
- **Amount:** fixed at the price when it was turned on. Raising a price doesn't change
  existing automatic payments; those companies have to turn it on again.
- **Turning off:** under Plan & usage. It's saved first and repeated to Cashfree until
  confirmed. The paid days stay. It also turns off when you set a plan by hand, or when
  the company deletes its account.
- **Another plan:** the new automatic payment replaces the old one, once it's approved.
- **Failed charges:** the company gets an email and can add a month by hand.
- **Payment history:** a page in the Mailer with every payment, failed ones included, and a CSV download.

Data: `mailerAutopays` (kept after an account is deleted, without the phone number);
each payment is in `mailerPlanOrders`. Tests: `node --test tests/mailer-autopay.cjs`.

## Bounces and spam reports

Resend may stop the whole account above 4% bounces or 0.08% spam complaints, so:

- **Blocked addresses:** a permanent bounce, a spam report, or an address on Resend's
  own suppression list is blocked for every company on shared sending
  (`mailerSharedBlocked`, stored as a hash). It also goes on that company's
  do-not-email list, and the campaign shows the bounce. Temporary bounces are ignored.
- **Paused companies:** over 30 days, a company is paused at 4% bounces (at least 5) or
  0.08% spam reports (at least 2). Nothing more goes out through shared sending,
  including the rest of a running campaign (checked every 10 seconds). The company
  and you get an email. Companies on their own email account are never paused.
- **Resuming:** `/admin/mailer-plans`, once the list is cleaned. Counting starts afresh.
  You can also pause a company or unblock an address there.
- **Limits:** the limits are per company, so many companies just under them, or several
  bad lists at once, can still push the account over. Watch Resend's Metrics page.

Rules: `lib/mailer/sending-health.ts`. Webhook: `services/mailer/delivery-events.ts`.
Tests: `node --test tests/mailer-bounces.cjs`.

## Not built yet

- Yearly prices, refunds in the app (use Cashfree) and tax invoices.
- Delivered and clicked numbers for live campaigns; only bounces are reported.
- A campaign still reaches at most 300 people, and a company's data must fit in one
  Firestore document (900 KB). Until both are fixed,
  Premium is off sale (`onSale: false` in `lib/mailer/plans.ts`): customers
  can't see or buy it, but you can still set it by hand on the Mailer Plans page.
