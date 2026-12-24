"use client";
// the card's fonts (the sample page gets them from the invite studio's layout)
import "@fontsource/great-vibes/400.css";
import "@fontsource/cinzel/500.css";
import "@fontsource/cinzel/600.css";
import "@fontsource/cormorant-garamond/500.css";
import "@fontsource/cormorant-garamond/600.css";
import "@fontsource/cormorant-garamond/500-italic.css";
import "@fontsource/tiro-devanagari-hindi/400.css";
import { useMemo, useState } from "react";
import { LangProvider } from "@/features/sacred-garden/components/i18n";
import { CardInvitation, InviteShell, MusicToggle, useInviteMusic, VelvetCurtainIntro } from "@/features/sacred-garden/components";
import { curtainCardContent } from "@/features/sacred-garden/lib/design-content";
import { changedParts, cssUrl } from "@/features/sacred-garden/lib/page-parts";

/** Curtain Card: silk curtains to open, then the invitation as one linen page. cover={false}: already open. */
export default function CurtainCardWebsite({ c, form, rsvp = null, cover = true }) {
  const [opened, setOpened] = useState(!cover);
  const d = useMemo(() => curtainCardContent(c, form), [c, form]);
  const music = useInviteMusic({ src: c.music || undefined });
  // the couple's own words and artwork (lib/page-parts.js)
  const own = changedParts("curtain-card", form);
  const words = useMemo(() => ({ lang: "en", words: changedParts("curtain-card", form, "t") }), [form]);
  const artwork = { ...(own.ccVine && { "--inv-vine": cssUrl(own.ccVine) }), ...(own.ccCorner && { "--inv-corner": cssUrl(own.ccCorner) }) };
  return <InviteShell locked={!opened} theme={artwork}><LangProvider value={words}>
    {cover && <VelvetCurtainIntro names={`${d.groom} & ${d.bride}`} onOpen={music.play} onDone={() => setOpened(true)} />}
    <CardInvitation d={d} active={opened} rsvp={rsvp ?? false} brand={false} />
    {opened && c.music && <MusicToggle playing={music.playing} onToggle={music.toggle} />}
  </LangProvider></InviteShell>;
}
