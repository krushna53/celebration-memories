import WeddingLanding from "@/features/invite-studio/components/WeddingLanding";
import "@/features/invite-studio/styles";

export const metadata = { title: "EveryMoment Wedding — Wedding invitations & video reels", robots: { index: false, follow: false } };

/**
 * The old EveryMoment Wedding homepage with its own header and footer (SiteHeader and SiteFooter, inside
 * WeddingLanding). Everything renders inside .invite-studio, the only place studio.css applies. The wedding designs list is on /weddings/designs.
 */
export default function WeddingInvitations() {
  return (
    <main className="invite-studio">
      <WeddingLanding />
    </main>
  );
}
