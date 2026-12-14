"use server";

import { revalidatePath } from "next/cache";

import { supabaseServer } from "@/lib/supabase/server";

/** Disconnects an app (e.g. ChatGPT) from the signed-in account: Supabase Auth deletes its tokens and sessions. */
export async function revokeConnectedAppAction(clientId: string): Promise<{ success: true } | { success: false; error: string }> {
  if (!/^[A-Za-z0-9._~-]{1,200}$/.test(clientId)) return { success: false, error: "That app couldn't be found." };
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || user.is_anonymous) return { success: false, error: "You've been signed out — please sign in again." };
  const { error } = await supabase.auth.oauth.revokeGrant({ clientId });
  if (error) return { success: false, error: "That app couldn't be disconnected. Please try again." };
  revalidatePath("/account/connected-apps");
  return { success: true };
}
