"use client";
import { WI } from "@/features/invite-studio/lib/routes.mjs";
import { SiteFooter, SiteHeader } from "@/features/invite-studio/components/ui";
import AiVideoSetup from "@/features/invite-studio/components/AiVideoSetup";
export default function AiVideoPage() {
  return <main className="studio ai-reel-page"><SiteHeader active={`${WI}/reels`} />
    <section className="hero compact"><p className="eyebrow">AI WEDDING VIDEO</p><h1>Your photo, <em>in motion.</em></h1><p>Choose your video settings and review the estimated cost before any paid generation.</p></section>
    <AiVideoSetup />
    <SiteFooter />
  </main>;
}
