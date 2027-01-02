"use server";

import { headers } from "next/headers";
import { z } from "zod";

import type { CheckoutResult } from "@/features/consultation/actions";
import { getClientIp, hashIp } from "@/lib/ip-hash";
import { orderReel, ReelOrderError, resumeReelCheckout, saveReelDetails } from "@/services/ai-wedding-reels";

const orderSchema = z.object({
  slug: z.string().max(60),
  details: z.unknown(),
  name: z.string().trim().min(2, "Please enter your name.").max(100),
  email: z.string().trim().email("Please enter a valid email address.").max(200),
  phone: z.string().transform((v) => v.replace(/[\s()-]/g, "")).pipe(z.string().regex(/^\+?\d{10,15}$/, "Please enter your mobile number, with the country code if it isn't Indian.")),
});

async function attempt<T>(run: () => Promise<T>): Promise<{ success: true; data: T } | { success: false; error: string }> {
  try {
    return { success: true, data: await run() };
  } catch (err) {
    if (err instanceof ReelOrderError) return { success: false, error: err.message };
    console.error("[ai-reels]", err instanceof Error ? err.message : err);
    return { success: false, error: "Something went wrong. Please try again, or message us on WhatsApp." };
  }
}

export async function orderReelAction(input: { slug: string; details: unknown; name: string; email: string; phone: string }): Promise<CheckoutResult> {
  const parsed = orderSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };
  const ipHash = hashIp(getClientIp(await headers()));
  return attempt(() => orderReel({ ...parsed.data, details: parsed.data.details, ipHash }));
}

export async function resumeReelAction(token: string): Promise<CheckoutResult> {
  return attempt(() => resumeReelCheckout(token));
}

export async function saveReelDetailsAction(token: string, details: unknown): Promise<{ success: true } | { success: false; error: string }> {
  const saved = await attempt(() => saveReelDetails(token, details));
  return saved.success ? { success: true } : saved;
}
