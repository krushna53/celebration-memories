export const weddingPublicationPrice = { amountPaise: 49_900, currency: "INR" } as const;

export const weddingPublicationPriceLabel = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: weddingPublicationPrice.currency,
  maximumFractionDigits: 0,
}).format(weddingPublicationPrice.amountPaise / 100);
