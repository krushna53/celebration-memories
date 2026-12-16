"use server";

import { PUNJABI_DEMO_SLUG } from "@/features/client-access/wedding-fields";
import { createPreviewToken } from "./share";

export async function shareWeddingPreview(changes: Record<string, string>) {
  try {
    const token = createPreviewToken(PUNJABI_DEMO_SLUG, changes);
    return token ? { token } : { error: "The draft is too large to share. Shorten the ceremony descriptions and try again." };
  } catch {
    return { error: "A share link could not be created. Try again." };
  }
}
