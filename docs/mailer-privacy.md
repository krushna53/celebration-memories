# Event Mailer: personal data

What the app does. It doesn't replace a privacy policy, a data agreement with
customers or legal advice.

- **Do-not-email list** (`optOuts` in the Mailer data): everyone who unsubscribed,
  by address. It outlives the contact, so deleting and importing someone again
  brings them in unsubscribed. Subscribing them again needs the admin to confirm
  they asked, which is saved as their permission.
- **Permission records** (`contact.permission`): reason, source and date.
  Required when adding a contact or importing a CSV. Contacts from before this
  show "No permission recorded" and can still be emailed.
- **Deleting a person** (Contacts, or Data & privacy by address) removes their
  name and address from contacts, lists, sent campaigns, the automation and
  announcement logs, and birthday / anniversary posts with their card images.
  Campaign totals stay.
- **Exporting a person** (Data & privacy) downloads one JSON file without
  anything about colleagues.
- **Public posts** (`contact.publicPostsAgreedAt`): birthday and work anniversary
  posts name only people recorded as having agreed (contact form, Data & privacy,
  or a "Public Posts" CSV column). It's checked again when posting, from the app
  and from the Claude connector. Withdrawing takes someone out of drafts, not out
  of posts that are already public.
- **Deleting old data** (`retentionMonths`, off until the admin chooses 1, 2 or 3
  years): forgets who got older campaigns and deletes older automation and
  announcement logs and unposted social drafts. Runs once a day from
  `/api/cron/mailer-automations`, for companies without automations too. Contacts,
  opt-outs, campaign totals and the record of published posts stay.
- **OpenAI** gets placeholders instead of contacts' names, email addresses and
  phone numbers (`lib/mailer/ai-names.ts`); the real ones are put back on our
  server.
- **Blocked addresses** (`mailerSharedBlocked`): addresses that bounced or reported
  spam on shared sending, stored as a SHA-256 hash without saying whose contact they
  were. They stay when a person or company is deleted, so the block keeps working.
- **Plan payments** (`mailerPlanOrders`) stay after an account is deleted, for the
  accounts: company id, plan, amount and dates. The phone number is removed.
- **Deleting an account** first deletes the company's Mailer data in Firestore,
  its email settings, social connections, shared-sending domain and images
  (`services/mailer/delete-company.ts`). If that fails, the account is kept.

Not covered, so handle these by hand:

- Posts already on LinkedIn or Instagram: the app lists the links to delete.
- Names typed into a campaign's text or a campaign's social post.
- Names typed into an AI request that aren't in Contacts, and other details an
  admin types there (OpenAI sees those).
- Copies held by others: Resend or SMTP logs, OpenAI, Firebase backups.
- A campaign that's sending while someone is deleted may still reach them.

Rules: `lib/mailer/privacy.ts`. Live logs and posts: `services/mailer/person-data.ts`.
Tests: `node --test tests/mailer-privacy.cjs`.

## Terms acceptance

Every sign-up form has a required terms box. Who agreed, to which version, when and
where is saved on the login (`app_metadata.legal_acceptances`, server-only). A
company that hasn't agreed to the current version is asked before the Event Mailer or
Email Settings opens. Every Mailer server action, social connection and Claude
connector tool checks too (`services/mailer/terms-gate.ts`); automatic emails already
switched on keep going out. "Sign in with Google" on the login page asks once
(`app/accept-terms`). After changing `/terms` or `/privacy` in a way people should agree to
again, update `LEGAL_VERSION` in `lib/legal.ts`. The record is deleted with the login.
Tests: `node --test tests/legal.cjs`.
