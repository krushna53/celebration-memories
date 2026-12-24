import { WI } from "@/features/invite-studio/lib/routes.mjs";
import PlanCards from "@/features/invite-studio/components/PlanCards";
import PricingCustomise from "@/features/invite-studio/components/PricingCustomise";
import { SiteHeader, SiteFooter } from "@/features/invite-studio/components/ui";
export default function PricingPage() {
    return <main className="studio"><SiteHeader active={`${WI}/pricing`} />
      <section className="hero compact"><p className="eyebrow">BASIC · PREMIUM · PRO</p><h1>An invitation for <em>every celebration.</em></h1><p>Explore simple cards, animated invitations and complete wedding journeys. Choose a collection to see its matching designs.</p></section>
      <PlanCards detailed />
      <PricingCustomise />
      <SiteFooter /></main>;
}
