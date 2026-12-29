import { redirect } from "next/navigation";
import WeddingShell from "@/features/invite-studio/components/WeddingShell";
import { WI } from "@/features/invite-studio/lib/routes.mjs";
import { SupportChatWidget } from "@/features/support/support-chat-widget";
import UnderNav from "@/features/sacred-garden/under-nav";
import { wizardStepHref } from "@/features/start/wizard-steps";
import { savedGardenForm } from "@/features/sacred-garden/guided-store";
import { getDraftEventByToken } from "@/services/event-drafts";
import { RsvpTeaserSection } from "@/features/rsvp/rsvp-teaser-section";
import { sampleFor } from "@/features/sacred-garden/lib/invitation-form";
import { designFromLink } from "@/features/sacred-garden/lib/website-designs";
import CreateInvitation from "./CreateInvitation";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Create Your Wedding Website with Live Preview | EveryMoment",
  description: "Add your names, functions, venue and photos and watch your wedding website take shape as you type. No account needed to start.",
};

/**
 * The website maker, under the wedding header (`?design=<slug>` opens it in that design, with the couple's saved details). Pay and Save draft keep the website as the
 * visitor's own draft (features/sacred-garden/guided-actions.ts), then sign-in, payment and publishing
 * happen at /account/weddings, as for the wedding editor; a wizard link (`?draft=<token>`) opens its Design step instead.
 */
export default async function CreateWeddingWebsitePage({ searchParams }) {
  const { draft, design } = await searchParams;
  if (typeof draft === "string" && draft && (await getDraftEventByToken(draft))) redirect(wizardStepHref(draft, "design"));
  const saved = await savedGardenForm(), showcase = designFromLink(design);
  const form = saved ? { ...saved, ...(showcase !== undefined && { showcase }) } : sampleFor(showcase);
  return (
    <WeddingShell active={`${WI}/websites`} contactBand={false} chat={false}>
      <UnderNav>
        <CreateInvitation key={form.showcase} initialForm={form} rsvp={<RsvpTeaserSection category="wedding" sample />} />
      </UnderNav>
      <SupportChatWidget />
    </WeddingShell>
  );
}
