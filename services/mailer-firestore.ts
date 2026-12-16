import "server-only";

import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

/**
 * The Firestore connection the Event Mailer uses when
 * MAILER_EMAIL_CONFIG_STORE=firestore (Email Configuration and Mailer
 * data). Server-only: the Admin SDK signs in with the service account in
 * FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY, and
 * the project's security rules deny every browser read and write.
 *
 * Each company's data sits under mailerTenants/{tenantId}.
 */

const APP_NAME = "mailer-email-config";
let cached: Firestore | null = null;

export class MailerFirestoreSetupError extends Error {
  constructor(message = "Firebase isn't set up on the server (FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY).") {
    super(message);
    this.name = "MailerFirestoreSetupError";
  }
}

/**
 * A clear message for Firestore failures that are setup problems (wrong
 * key, no database, missing permission) rather than a passing network
 * blip, so they aren't hidden behind "please try again". Null otherwise.
 */
export function describeFirestoreSetupProblem(err: unknown): string | null {
  const code = (err as { code?: unknown })?.code;
  const message = String((err as { message?: unknown })?.message ?? "");
  if (code === 16 || code === "unauthenticated" || code === "app/invalid-credential" || /invalid_grant|invalid JWT|account not found/i.test(message)) {
    return "Firebase rejected the service-account key. Check FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY (the key may have been deleted or belong to another project), and that the server clock is correct.";
  }
  if (code === 7 || code === "permission-denied") {
    if (/has not been used|is disabled|SERVICE_DISABLED/i.test(message)) {
      return "The Cloud Firestore API is turned off for this Firebase project. Enable it in Google Cloud Console (APIs & Services), then try again.";
    }
    return "The Firebase service account isn't allowed to use Firestore. Give it the \"Cloud Datastore User\" role in Google Cloud IAM.";
  }
  if (code === 5 || code === "not-found") {
    return "There's no Firestore database in this Firebase project yet. Create one (Firebase console → Firestore Database → Create database).";
  }
  return null;
}

export function mailerFirestore(): Firestore {
  if (cached) return cached;
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY);
  if (!projectId || !clientEmail || !privateKey) throw new MailerFirestoreSetupError();
  const existing = getApps().find((a) => a.name === APP_NAME);
  let app = existing;
  if (!app) {
    try {
      app = initializeApp({ credential: cert({ projectId, clientEmail, privateKey }), projectId }, APP_NAME);
    } catch (err) {
      console.error("[mailer] firebase init failed", { code: (err as { code?: unknown }).code });
      throw new MailerFirestoreSetupError(
        "FIREBASE_PRIVATE_KEY isn't a valid service-account key. Paste the whole private_key value (from -----BEGIN PRIVATE KEY----- to -----END PRIVATE KEY-----).",
      );
    }
  }
  const db = getFirestore(app);
  if (!existing) db.settings({ ignoreUndefinedProperties: true });
  cached = db;
  return db;
}

/**
 * Rebuilds a clean PEM from however the key was pasted: one line with
 * literal "\n" sequences (.env), real line breaks, line breaks turned into
 * spaces (some dashboards), still wrapped in the JSON's quotes or with its
 * trailing comma, or even the whole service-account JSON. Only the base64
 * body between the BEGIN/END markers is kept.
 */
export function normalizePrivateKey(raw: string | undefined): string | undefined {
  const value = raw?.trim();
  if (!value) return undefined;
  const unescaped = value.replace(/\\r/g, "").replace(/\\n/g, "\n");
  const match = unescaped.match(/-----BEGIN ((?:RSA )?PRIVATE KEY)-----([\s\S]*?)-----END \1-----/);
  if (!match) return unescaped.replace(/^["']|["'],?$/g, "");
  const label = match[1]!;
  const body = match[2]!.replace(/[^A-Za-z0-9+/=]/g, "");
  const lines = body.match(/.{1,64}/g) ?? [];
  return `-----BEGIN ${label}-----\n${lines.join("\n")}\n-----END ${label}-----\n`;
}

const SAFE_ID =/^[A-Za-z0-9_-]{1,128}$/;

/** Ids become Firestore path segments, so only plain ids are allowed (no "/" or ".."). */
export function isSafeFirestoreId(id: string): boolean {
  return SAFE_ID.test(id);
}

export function mailerTenantDoc(tenantId: string) {
  if (!isSafeFirestoreId(tenantId)) throw new Error("Invalid tenant id.");
  return mailerFirestore().collection("mailerTenants").doc(tenantId);
}
