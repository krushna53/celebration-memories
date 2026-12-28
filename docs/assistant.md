# Website chat assistant

The "Ask us" chat on EveryMoment's own pages. Guests' event pages keep the
older support widget.

- **Facts:** `lib/assistant/knowledge.ts` builds short passages from the same
  constants the site uses for plans, FAQs and prices, so they can't drift apart.
- **Finding the right ones:** OpenAI embeddings, cached in
  `assistant_embeddings`; if embeddings fail it falls back to keyword matching.
- **Answering:** `lib/assistant/chat.ts` (Responses API, fixed JSON shape).
- **Payment:** the model can only name an offer id from `lib/assistant/offers.ts`.
  The server adds the price and link, and payment happens on the normal
  checkout page. Card numbers and codes typed into the chat are removed
  before anything is sent to OpenAI.
- **A person:** hands over to WhatsApp with a short summary the customer can edit.
- **Limits:** 40 messages an hour per visitor, 1,500 a day in total
  (`services/assistant.ts`).
- **Event Mailer plans** are offered only when `MAILER_SHARED_RESEND_API_KEY`
  is set, because those plans can't send without it.

Needs `OPENAI_API_KEY`. Without it the chat sends people to WhatsApp.
