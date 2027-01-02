export const weddingPublicationPrice = { amountPaise: 49_900, currency: "INR" } as const;
/** Reopening any customer event for editing after its free window has closed (services/event-edit-window.ts). */
export const editUnlockPrice = { amountPaise: 10_000, currency: "INR" } as const;

/** Designs priced differently from the standard fee. */
const designPricePaise: Record<string, number> = { "royal-palace-3d": 99_900 };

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

/** For sentences about prices: the standard fee and the 3D design's. */
export const weddingPublicationPricesText = `${weddingPublicationPriceLabel}, or ${weddingPublicationPriceLabelFor("royal-palace-3d")} for the Royal Palace 3D design`;

export const editUnlockPriceLabel = formatPrice(editUnlockPrice.amountPaise);
