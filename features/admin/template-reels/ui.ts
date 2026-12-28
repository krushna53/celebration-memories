export const button = "rounded-lg border border-navy-950/15 px-3 py-2 text-sm font-semibold text-navy-900 hover:bg-navy-950/5 disabled:opacity-50";
export const primary = "rounded-lg bg-navy-950 px-3 py-2 text-sm font-semibold text-white hover:bg-navy-900 disabled:opacity-50";
export const field = "w-full min-w-0 rounded-lg border border-navy-950/15 bg-white px-3 py-2 text-sm font-normal";
export const card = "rounded-xl border border-navy-950/10 bg-white p-4";
export const labelled = "grid content-start gap-1 text-sm font-medium text-navy-950";

export const rupees = (amount: number) => `₹${amount.toLocaleString("en-IN", { maximumFractionDigits: amount < 100 ? 2 : 0 })}`;

/** Runs a server action, shows it as busy and then its message. */
export type Run = (key: string, work: () => Promise<{ success: boolean; error?: string }>, done: string, after?: () => void) => void;
