"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { canRequestClientCode, emailSchema, inviteCookie } from "./server";

export interface AuthState {
  email?: string;
  message?: string;
}

export async function clientOtpAction(state: AuthState, form: FormData): Promise<AuthState> {
  const parsed = emailSchema.safeParse(form.get("email"));
  if (!parsed.success) return { message: "Enter a valid email address." };

  const email = parsed.data;
  const jar = await cookies();
  const digest = jar.get(inviteCookie)?.value;
  const auth = (await supabaseServer()).auth;

  if (form.get("intent") !== "verify") {
    if (await canRequestClientCode(email, digest)) {
      await auth.signInWithOtp({ email, options: { shouldCreateUser: !!digest } });
    }
    return { email, message: "If this address has client access, you’ll receive a sign-in code. Use the code in the email." };
  }

  const code = String(form.get("code") ?? "").trim();
  if (!/^\d{6,10}$/.test(code)) return { email, message: "Enter the code from your email." };
  if (!(await canRequestClientCode(email, digest))) {
    return { email, message: "This code or invitation is invalid or expired." };
  }

  const { data, error } = await auth.verifyOtp({ email, token: code, type: "email" });
  if (error) return { email, message: "This code is invalid or expired. Request a new code." };

  const { data: { user } } = await auth.getUser();
  if (!user || user.id !== data.user?.id || user.email?.toLowerCase() !== email || !user.email_confirmed_at || user.is_anonymous) {
    return { email, message: "We couldn’t verify your email address." };
  }

  if (digest) {
    const { data: accepted, error: acceptError } = await supabaseAdmin()
      .rpc("accept_client_event_access", { digest, actor: user.id });
    jar.delete({ name: inviteCookie, path: "/client-access" });
    if (acceptError || !accepted) return { message: "This invitation could not be accepted. Ask your event administrator for a fresh link." };
  }
  redirect("/client-dashboard");
}

export async function resetClientInvitation() {
  (await cookies()).delete({ name: inviteCookie, path: "/client-access" });
  redirect("/client-access");
}

export async function clientSignOut() {
  await (await supabaseServer()).auth.signOut({ scope: "local" });
  redirect("/client-access");
}
