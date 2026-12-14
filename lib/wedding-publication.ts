export const weddingPublicationPrice = { amountPaise: 49_900, currency: "INR" } as const;
/** Reopening any customer event for editing after its free window has closed (services/event-edit-window.ts). */
export const editUnlockPrice = { amountPaise: 10_000, currency: "INR" } as const;

/**
 * Designs priced differently from the standard fee. Temporary: Royal Punjabi
 * Palace is ₹1 so the live Cashfree checkout can be tested with a real
 * payment. Remove the entry to go back to the standard price.
 */
const designPricePaise: Record<string, number> = {
  "royal-punjabi-palace": 100,
};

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
