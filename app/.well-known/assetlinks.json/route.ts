import { NextResponse } from "next/server";

import { androidAssetLinks } from "@/lib/app-links";

export const dynamic = "force-dynamic";

/** See lib/app-links.ts. */
export function GET() {
  const body = androidAssetLinks(process.env.ANDROID_APP_SHA256);
  return body ? NextResponse.json(body) : NextResponse.json({ error: "Not configured." }, { status: 404 });
}
