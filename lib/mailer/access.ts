import type { SignupRole } from "@/lib/signup-role";

/**
 * Who may use the Event Mailer: the platform owner, and companies (business
 * accounts), each with their own. Event hosts, vendors, event/business admins
 * and team members may not. Every way in checks this through
 * services/mailer/access.ts: the pages, server actions, LinkedIn/Instagram
 * connecting, the Claude connector and the automatic emails.
 */
export const MAILER_NOT_ALLOWED = "The Event Mailer is only available to business accounts.";

export function canUseMailer(role: string | null | undefined, signupRole: SignupRole | null): boolean {
  return role === "owner" || (role === "client" && signupRole === "business_owner");
}
