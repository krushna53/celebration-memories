"use client";
import dynamic from "next/dynamic";
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { RsvpWordsProvider } from "@/features/rsvp/rsvp-words";
import ChosenOpening from "@/features/sacred-garden/ChosenOpening";
import { buildInvitation } from "@/features/sacred-garden/lib/invitation-form";
import { royalElephantContent } from "@/features/sacred-garden/lib/design-content";

/** While a design is on its way (its script, then the couple's details). */
export function DesignLoading() {
  return <p role="status" style={{ display: "grid", placeItems: "center", minHeight: "100svh", margin: 0, color: "#6b5a4a", font: "16px/1.5 system-ui, sans-serif" }}>Opening your invitation…</p>;
}

const RoyalElephantInvitation = dynamic(() => import("@/features/wedding-showcase/RoyalElephantInvitation"), { loading: DesignLoading });
const CurtainCardWebsite = dynamic(() => import("@/features/sacred-garden/CurtainCardWebsite"), { loading: DesignLoading });

/**
 * A couple's website in one of the maker's designs other than Sacred Garden (lib/website-designs.js), for the
 * published event and the maker's preview. rsvp: the site's live RSVP section. cover={false}: without the opening.
 * @param {{ form: any, rsvp?: import("react").ReactNode, cover?: boolean }} props
 */
export default function WebsiteDesign({ form, rsvp = null, cover = true }) {
  const built = useMemo(() => buildInvitation(form), [form]);
  // a ready opening chosen in place of the design's own: it plays over the open page, and brings the music's button
  const film = cover && Boolean(built.opening) && built.opening !== "none";
  const c = useMemo(() => (film ? { ...built, music: "" } : built), [built, film]);
  const content = useMemo(() => royalElephantContent(c, form), [c, form]);
  // back from Google sign-in on the RSVP (its return link ends in #rsvp): no opening again, straight to the RSVP
  const [returning, setReturning] = useState(false);
  useLayoutEffect(() => { if (window.location.hash === "#rsvp") setReturning(true); }, []);
  useEffect(() => {
    if (!returning) return undefined;
    const go = () => document.getElementById("rsvp")?.scrollIntoView({ block: "start", behavior: "instant" });
    const timers = [0, 400, 1200, 2500].map((ms) => window.setTimeout(go, ms)); // again once pictures and the reply have loaded
    return () => timers.forEach(window.clearTimeout);
  }, [returning]);
  const open = !cover || returning || Boolean(c.opening);
  return <RsvpWordsProvider value={c.rsvpWords}>
    {film && <ChosenOpening key={c.opening} c={c} music={built.music} />}
    {form.showcase === "royal-elephant"
      ? <RoyalElephantInvitation content={content} rsvp={rsvp} cover={!open} />
      : <CurtainCardWebsite key={open ? "open" : "closed"} c={c} form={form} rsvp={rsvp} cover={!open} />}
  </RsvpWordsProvider>;
}
