"use client";

import { usePathname } from "next/navigation";

import { AssistantWidget } from "@/features/assistant/assistant-widget";
import SupportChat from "@/features/invite-studio/components/SupportChat";

/** Pages that show an invitation as guests see it: a WhatsApp link, not the assistant that sells EveryMoment. */
const INVITATION_PAGES = /^\/weddings\/(preview|journey-demo|websites\/.+)/;

/** The chat button on the wedding studio's pages. The assistant is Tailwind, so it stays outside .invite-studio. */
export default function StudioChat() {
  return INVITATION_PAGES.test(usePathname()) ? <div className="invite-studio" style={{ minHeight: 0 }}><SupportChat /></div> : <AssistantWidget />;
}
