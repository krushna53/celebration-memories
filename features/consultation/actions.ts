"use server";

import { headers } from "next/headers";
import { z } from "zod";

import { isConsultationPlan } from "@/lib/consultations";
import { getClientIp, hashIp } from "@/lib/ip-hash";
import { bookConsultation, ConsultationError, resumeCheckout, type CheckoutSession } from "@/services/consultations";

export type CheckoutResult = { success: true; data: CheckoutSession } | { success: false; error: string };

const bookingSchema = z.object({
  plan: z.string().refine(isConsultationPlan, "Please choose a call."),
  startsAt: z.string().datetime("Please choose a time."),
  name: z.string().trim().min(2, "Please enter your name.").max(100),
  email: z.string().trim().email("Please enter a valid email address.").max(200),
  phone: z.string().transform((v) => v.replace(/[\s()-]/g, "")).pipe(z.string().regex(/^\+?\d{10,15}$/, "Please enter your mobile number, with the country code if it isn't Indian.")),
  topic: z.string().trim().max(1000, "Please keep your note under 1,000 characters.").transform((v) => v || null),
  previousToken: z.string().max(64).optional(),
});

async function checkout(open: () => Promise<CheckoutSession>): Promise<CheckoutResult> {
  try {
    return { success: true, data: await open() };
  } catch (err) {
    if (err instanceof ConsultationError) return { success: false, error: err.message };
    console.error("[consultations] checkout failed", err instanceof Error ? err.message : err);
    return { success: false, error: "Something went wrong. Please try again, or message us on WhatsApp." };
  }
}

export async function bookConsultationAction(input: z.input<typeof bookingSchema>): Promise<CheckoutResult> {
  const parsed = bookingSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };
  const { plan, ...rest } = parsed.data;
  if (!isConsultationPlan(plan)) return { success: false, error: "Please choose a call." };
  const ipHash = hashIp(getClientIp(await headers()));
  return checkout(() => bookConsultation({ ...rest, plan, ipHash }));
}

export async function resumeConsultationAction(token: string): Promise<CheckoutResult> {
  return checkout(() => resumeCheckout(token));
}
