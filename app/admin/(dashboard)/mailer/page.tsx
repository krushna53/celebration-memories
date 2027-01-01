import { redirect } from "next/navigation";

import { getCurrentAdmin } from "@/services/admin-auth";
import { mailerAllowed } from "@/services/mailer/access";
import { getMailerMode } from "@/lib/mailer/mode";
import { MailerApp } from "@/features/mailer/mailer-app";
import { mailerCallAction } from "@/features/mailer/actions";
import { AcceptTerms } from "@/features/legal/accept-terms";
import { mustAgreeFirst } from "@/services/mailer/terms-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Event Mailer — EveryMoment Admin" };

/**
 * Corporate Event Mailer. For companies (business accounts) and the
 * platform owner, each with their own (lib/mailer/access.ts).
 * The normal admin login and role check apply in every mode (mock mode
 * only changes where Mailer data is stored, see lib/mailer/mode.ts).
 */
export default async function AdminMailerPage() {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/login");
  if (!(await mailerAllowed(admin))) redirect("/admin");

  const mode = getMailerMode();
  // "supabase" only shows a "not set up" notice, so there's nothing to agree to yet.
  if (mode !== "supabase" && (await mustAgreeFirst(admin.role))) return <AcceptTerms />;
  return <MailerApp mode={mode} call={mode === "live" ? mailerCallAction : undefined} />;
}
