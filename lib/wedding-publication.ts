export const weddingPublicationPrice = { amountPaise: 49_900, currency: "INR" } as const;
/** Reopening any customer event for editing after its free window has closed (services/event-edit-window.ts). */
export const editUnlockPrice = { amountPaise: 10_000, currency: "INR" } as const;

/** Designs priced differently from the standard fee (none today). */
const designPricePaise: Record<string, number> = {};

export function weddingPublicationPriceFor(designSlug: string) {
  return { amountPaise: designPricePaise[designSlug] ?? weddingPublicationPrice.amountPaise, currency: weddingPublicationPrice.currency };
}

const formatPrice = (amountPaise: number) => new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: weddingPublicationPrice.currency,
  maximumFractionDigits: 0,
}).format(amountPaise / 100);

export const weddingPublicationPriceLabel = formatPrice(weddingPublicationPrice.amountPaise);

export function weddingPublicationPriceLabelFor(designSlug: string) {
  return formatPrice(weddingPublicationPriceFor(designSlug).amountPaise);
}

export const editUnlockPriceLabel = formatPrice(editUnlockPrice.amountPaise);
