// Every EveryMoment Wedding page (home, designs, cards, reels, card maker, wedding websites, FAQ…) lives
// under this one folder, so the wedding product has its own URL space next to the main site.
// Links build on it (`${WI}/cards`); change it here and every link follows. Old URLs (/cards, /reels/create,
// /designs/wedding/…, /wedding-websites/…) redirect here (next.config.ts).
// Plain .mjs so the server code and its node tests can import it too.
export const WI = "/wedding-invitations";
