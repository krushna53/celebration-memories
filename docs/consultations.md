# Paid consultations

Customers book and pay for a one-to-one Google Meet call at `/consultation`.
The owner runs them from `/admin/consultations`.

## Before it goes live

1. Apply `supabase/migrations/20261227150000_payment_alerts_consultations_assistant.sql`.
   Payments also record an alert in a table from this file, so apply it **before** deploying.
2. Open `/admin/consultations` and paste a Google Meet link. Without one,
   customers are told the link will be emailed to them.
3. Check the days and hours (default Monday to Saturday, 11 am to 7 pm India time).

## Calls and prices

Edit `CONSULTATION_PLANS` in `lib/consultations.ts`. The booking page, the
checkout and the chat assistant all read it. The browser never sends a price.

| Call | Price | Length |
| --- | --- | --- |
| Getting Started call | ₹99 | 60 min |
| Build It Together | ₹799 | 90 min |
| Business Setup | ₹1,999 | 90 min |

## How a booking works

- A time is held for 20 minutes while the customer pays through Cashfree. A
  database constraint stops two bookings overlapping.
- Payment is confirmed with Cashfree by the webhook and by the booking page.
  Both can run at once; only one confirms it and sends the emails.
- A payment that arrives after the hold ended and the time was taken goes to
  **review**: the owner is told and picks a new time with the customer.
- `/consultation/booking/<token>` is private. The token is the customer's key.

## Payment alerts

`services/payment-alerts.ts` emails `PAYMENT_ALERT_EMAIL` (`lib/constants.ts`,
info@krushna53.com) once per confirmed payment to EveryMoment. An alert that
fails to send is retried by the half-hourly `mailer-automations` cron. Guest
ticket payments go to the host's own account, so they are not included.
