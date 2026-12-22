import { SiteShell } from "@/components/layout/site-shell";
import WeddingLanding from "@/features/invite-studio/components/WeddingLanding";
import "@/features/invite-studio/styles";
import { SITE_NAME } from "@/lib/constants";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";

export const metadata = { title: "EveryMoment Wedding — Wedding invitations & video reels", robots: { index: false, follow: false } };

/**
 * The old EveryMoment Wedding homepage with its own header (the studio's SiteHeader, inside
 * WeddingLanding) instead of the site's navbar; the site's footer follows. Everything renders inside
 * .invite-studio, the only place studio.css applies. The wedding designs list is on /wedding-invitations/designs.
 */
export default function WeddingInvitations() {
  return (
    <SiteShell honoreeName={SITE_NAME} navLinks={PLATFORM_NAV_LINKS} showLogin hideChatWidget hideNavbar>
      <div className="invite-studio">
        <WeddingLanding />
      </div>
    </SiteShell>
  );
}
