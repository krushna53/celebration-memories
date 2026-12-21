// The invitation studio: cards (/create, /cards), video reels (/reels…), love-story reels (/create/story,
// /reels/stories), wedding demos and the FAQ. Moved from krushna-53-invitations; its code lives in
// features/invite-studio. Everything here renders inside .invite-studio, the only place studio.css applies.
import "@fontsource/great-vibes/400.css";
import "@fontsource/pinyon-script/400.css";
import "@fontsource/parisienne/400.css";
import "@fontsource/cinzel/500.css";
import "@fontsource/cinzel/600.css";
import "@fontsource/marcellus/400.css";
import "@fontsource/cormorant-garamond/500.css";
import "@fontsource/cormorant-garamond/600.css";
import "@fontsource/cormorant-garamond/500-italic.css";
import "@fontsource/playfair-display/500.css";
import "@fontsource/playfair-display/600.css";
import "@fontsource/playfair-display/400-italic.css";
import "@fontsource/alex-brush/400.css";
import "@fontsource/allura/400.css";
import "@fontsource/cinzel-decorative/700.css";
import "@fontsource/italiana/400.css";
import "@fontsource/yatra-one/400.css";
import "@fontsource/rozha-one/400.css";
import "@fontsource/tiro-devanagari-hindi/400.css";
import "@fontsource/amiri/400.css";
import "@fontsource/noto-sans-gurmukhi/500.css";
import "@fontsource/noto-serif-bengali/500.css";
import "@/features/invite-studio/studio.css";
import SupportChat from "@/features/invite-studio/components/SupportChat";

export const metadata = {
  title: "EveryMoment Wedding — Wedding invitations & video reels",
  description: "Create and share wedding invitations and video reels with EveryMoment Wedding.",
};

export const viewport = { themeColor: "#1e1b4b" };

export default function InviteStudioLayout({ children }) {
  return (
    <div className="invite-studio">
      {children}
      <SupportChat />
    </div>
  );
}
