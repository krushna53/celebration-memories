---
name: birthday
description: List upcoming employee birthdays and work anniversaries for the EveryMoment Event Mailer from a contacts CSV (or the built-in sample), as a table. Use when asked "kiska birthday hai", "whose birthday is coming up", "is month/Feb se June ke birthdays", work anniversaries, or to check a contacts CSV for occasions. Read-only — never sends email or changes data.
argument-hint: "[contacts.csv] [from YYYY-MM-DD] [to YYYY-MM-DD]"
allowed-tools: Bash(node scripts/agents/upcoming-occasions.cjs:*), Read, Grep, Glob
---

# Birthday: upcoming birthdays & work anniversaries

Reply in the language the user writes in (simple Hindi/Hinglish or English).

## Steps

1. Work out the inputs from the request or `$ARGUMENTS`:
   - **CSV path**: optional. Without one, the helper uses the Mailer's built-in
     sample contacts. Say so in the answer.
   - **Window**: start date (`--today`) and number of days (`--days`, 0–366).
     The end day is **inclusive** (the script keeps `date <= today + days`).
     Example: 1 Feb → 30 Jun 2026 is `--today 2026-02-01 --days 149`.
     With no dates given, leave out `--today` (today in Asia/Kolkata) and use
     `--days 30`.
   - If the window is longer than 366 days, run the helper more than once.

2. Run the read-only helper from the project root:

   ```bash
   node scripts/agents/upcoming-occasions.cjs [path/to/contacts.csv] --today YYYY-MM-DD --days N --json
   ```

   The CSV uses the Mailer's import columns: First Name, Last Name, Email,
   Date of Birth, Joining Date, Roles, Department.

3. Filter to what was asked (only birthdays, only anniversaries, or both).
   Then answer with a short table sorted by date:

   | Date | Occasion | Person | Years (anniversaries only) |

   Also give the count and the exact command you ran. If something was
   filtered out (for example anniversaries when only birthdays were asked),
   mention it in one line.

4. If the user asks **what email will go out** or **why someone did not get
   one**, read the real rules. Don't guess:
   - `lib/mailer/automations.ts`: personal emails (`planAutomations`,
     `upcomingOccasions`, send hour, per-day dedupe)
   - `lib/mailer/announcements.ts`: team announcements
     (`announcementAudience`, `celebrationDaysFor`, holiday/Sunday shifting)
   - `lib/holidays.ts`: company holidays

   For the deeper "why didn't X get an email?" diagnosis or running the
   tests, hand off to the `birthday-agent` subagent.

## Rules

- **Read-only.** Never send email, call Resend, run the automations job, or
  write to Supabase, Firestore or any file. To send, the user goes to
  Event Mailer → Automations → Run now → Preview → Confirm.
- **No secrets.** Never open `.env`, `.env.local` or any key or token file.
- **Privacy.** Show only name, occasion and date. Never send contact data to
  an outside service.
- Don't invent people or dates. For the user's real team, ask for a CSV
  export from Contacts.
