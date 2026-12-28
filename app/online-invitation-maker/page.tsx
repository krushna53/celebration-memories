import { LandingPage, landingPageMetadata } from "@/features/seo/landing-page";

const SLUG = "online-invitation-maker";

export const revalidate = 3600;
export const metadata = landingPageMetadata(SLUG);

export default function Page() {
  return <LandingPage slug={SLUG} />;
}
