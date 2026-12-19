import "server-only";

import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

/**
 * Server-side Firebase (Firestore) using the service account in
 * FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY.
 * Used only for each user's LinkedIn connection (services/social-connections.ts);
 * logins stay in Supabase. Only server
 * code touches it; Firestore security rules should deny all client access.
 */

export function firebaseConfigured(): boolean {
  return Boolean(process.env.FIREBASE_PROJECT_ID?.trim() && process.env.FIREBASE_CLIENT_EMAIL?.trim() && process.env.FIREBASE_PRIVATE_KEY?.trim());
}

function app(): App {
  const existing = getApps().find((a) => a.name === "everymoment-server");
  if (existing) return existing;
  if (!firebaseConfigured()) throw new Error("Firebase isn't configured (FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY).");
  // .env / Netlify usually store the key on one line with literal \n, sometimes wrapped in
  // quotes; copy-pasting through chat or docs can turn those into curly quotes.
  const privateKey = process.env.FIREBASE_PRIVATE_KEY!.trim().replace(/^["'\u201c\u201d]+|["'\u201c\u201d]+$/g, "").replace(/\\n/g, "\n");
  return initializeApp(
    {
      credential: cert({
        projectId: process.env.FIREBASE_PROJECT_ID!.trim(),
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL!.trim(),
        privateKey,
      }),
    },
    "everymoment-server",
  );
}

let cached: Firestore | null = null;

export function firestore(): Firestore {
  if (!cached) cached = getFirestore(app());
  return cached;
}
