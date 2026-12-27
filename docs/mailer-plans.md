# Event Mailer plans and EveryMoment sending

| Plan | Price / month | Contacts | Emails / month | Sends through |
|---|---|---|---|---|
| Free | ₹0 | 50 | 50 | EveryMoment's shared Resend account |
| Team | ₹399 | 250 | 1,000 | Shared |
| Business | ₹699 | 500 | 3,000 | Shared |
| Premium | ₹999 | 2,000 | 50,000 | The company's own Resend account, which it pays for |

The numbers live in `lib/mailer/plans.ts`.

## Switching it on

1. Create a Resend account just for this, with a **Full access** API key. Resend's
   plan limits how many domains it holds, and each company uses one.
2. Set `MAILER_SHARED_RESEND_API_KEY` on the server. The Mailer must be in live
   mode with `MAILER_EMAIL_CONFIG_STORE=firestore`.
3. Assign plans at `/admin/mailer-plans`. A company without one is treated as Free.
4. Then set `MAILER_PLAN_LIMITS=on`. Until then only shared sending is limited.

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

## Not built yet

- Checkout: collect payment yourself, then assign the plan.
- Bounce and complaint handling. All shared companies share one reputation, so
  watch the Resend dashboard and move or stop a company with a bad list.
- A campaign still reaches at most 300 people, and a company's data must fit in one
  Firestore document (900 KB). Fix both before selling Premium.
