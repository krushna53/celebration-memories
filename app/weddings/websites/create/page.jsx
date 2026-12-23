import { redirect } from "next/navigation";
import WeddingShell from "@/features/invite-studio/components/WeddingShell";
import { WI } from "@/features/invite-studio/lib/routes.mjs";
import { SupportChatWidget } from "@/features/support/support-chat-widget";
import UnderNav from "@/features/sacred-garden/under-nav";
import { wizardStepHref } from "@/features/start/wizard-steps";
import { savedGardenForm } from "@/features/sacred-garden/guided-store";
import { getDraftEventByToken } from "@/services/event-drafts";
import { RsvpTeaserSection } from "@/features/rsvp/rsvp-teaser-section";
import CreateInvitation from "./CreateInvitation";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Create your wedding website | EveryMoment",
  description: "Fill in your details on the left and see your wedding website take shape on the right.",
};

/**
 * The Sacred Garden create page, under the wedding header. Pay and Save draft keep the website as the
 * visitor's own draft (features/sacred-garden/guided-actions.ts), then sign-in, payment and publishing
 * happen at /account/weddings, as for the wedding editor; a wizard link (`?draft=<token>`) opens its Design step instead.
 */
export default async function CreateWeddingWebsitePage({ searchParams }) {
  const { draft } = await searchParams;
  if (typeof draft === "string" && draft && (await getDraftEventByToken(draft))) redirect(wizardStepHref(draft, "design"));
  const saved = await savedGardenForm();
  return (
    <WeddingShell active={`${WI}/websites`} contactBand={false}>
      <UnderNav>
        <CreateInvitation initialForm={saved ?? undefined} rsvp={<RsvpTeaserSection category="wedding" />} />
      </UnderNav>
      <SupportChatWidget />
    </WeddingShell>
  );
}
