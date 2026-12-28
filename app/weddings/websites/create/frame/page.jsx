import { notFound } from "next/navigation";
import { RsvpTeaserSection } from "@/features/rsvp/rsvp-teaser-section";
import { otherDesign } from "@/features/sacred-garden/lib/website-designs";
import { gardenSiteTheme } from "@/templates/SacredGarden/theme";
import { TemplateThemeWrapper } from "@/templates/shared/template-theme-wrapper";
import FramedDesign from "./FramedDesign";

export const metadata = { title: "Website preview", robots: { index: false, follow: false } };

/** The website maker's preview (features/sacred-garden/DesignFrame.jsx): empty until the maker sends the form. */
export default async function DesignFramePage({ searchParams }) {
  const { design, cover } = await searchParams;
  const found = otherDesign(design);
  if (!found) notFound();
  return <FramedDesign cover={cover === "1"}
    rsvp={<TemplateThemeWrapper theme={gardenSiteTheme(found.site)}><RsvpTeaserSection category="wedding" sample /></TemplateThemeWrapper>} />;
}
