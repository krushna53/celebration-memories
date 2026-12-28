// The invitation studio: cards (/weddings/create, /weddings/cards), video reels (/reels…), love-story reels (/weddings/create/story,
// /weddings/reels/stories), wedding demos and the FAQ. Moved from krushna-53-invitations; its code lives in
// features/invite-studio. Everything here renders inside .invite-studio, the only place studio.css applies.
import "@/features/invite-studio/styles";
import StudioChat from "@/features/invite-studio/components/StudioChat";

export const metadata = {
  title: "EveryMoment Wedding — Wedding invitations & video reels",
  description: "Create and share wedding invitations and video reels with EveryMoment Wedding.",
};

export const viewport = { themeColor: "#1e1b4b" };

export default function InviteStudioLayout({ children }) {
  return (
    <>
      <div className="invite-studio">{children}</div>
      <StudioChat />
    </>
  );
}
