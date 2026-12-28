import { NextResponse } from "next/server";

import { appleAppSiteAssociation } from "@/lib/app-links";

export const dynamic = "force-dynamic";

/** See lib/app-links.ts. */
export function GET() {
  const body = appleAppSiteAssociation(process.env.APPLE_TEAM_ID);
  return body ? NextResponse.json(body) : NextResponse.json({ error: "Not configured." }, { status: 404 });
}
