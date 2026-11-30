import { NextResponse } from "next/server";

import { draftUrlForShowcase } from "@/features/wedding-showcase/start-from-showcase";

/**
 * "Create your own" for the sample websites that are plain HTML pages (public/invites/…), which cannot call a Server
 * Action: their button is a normal form that POSTs { slug } here. Does exactly what the React samples' button does
 * (a fresh draft with that sample's design) and sends the visitor on to the editor with a 303, so the browser follows
 * with a GET. Only same-site forms are accepted.
 */
export async function POST(request: Request) {
  // the site's own host as the browser saw it (behind Netlify's proxy request.url may not carry it)
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const origin = request.headers.get("origin");
  if (origin && host && new URL(origin).host !== host) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const form = await request.formData();
  const destination = await draftUrlForShowcase(String(form.get("slug") ?? ""));
  return NextResponse.redirect(new URL(destination, request.url), 303);
}
