export const weddingPublicationPrice = { amountPaise: 100, currency: "INR" } as const;

export const weddingPublicationPriceLabel = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: weddingPublicationPrice.currency,
  maximumFractionDigits: 0,
}).format(weddingPublicationPrice.amountPaise / 100);
