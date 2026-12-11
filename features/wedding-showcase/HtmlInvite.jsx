"use client";
import { useEffect, useRef } from "react";
import { byDay, when } from "./pages/parts";

/*
 * Full-page sample invitations rendered on their own React route. Inside the app's React screens (the editor's live
 * preview, gallery card and "see the opening") the same route is shown in a frame, and the editor sends it the couple's
 * details so the preview follows what they type. The invitation behavior script fills them in.
 */

/** page design (PAGES key) → its HTML page */
export const HTML_PAGES = { royalelephant: "/wedding/webpages/royal-elephant" };
/** opening (STYLES key) → the HTML page whose opening it is */
export const HTML_OPENINGS = { royalfold: "/wedding/webpages/royal-elephant" };

const FROM_APP = "royal-elephant-app";
const FROM_PAGE = "royal-elephant";

/** What the page needs from buildInvitation()'s content to show the couple's own details. */
export function htmlInviteContent(c) {
  const w = when(c);
  const start = new Date(c.countdown.date);
  const stamp = (d) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const names = `${c.couple.first} & ${c.couple.second}`;
  const calendar = Number.isNaN(start.getTime())
    ? ""
    : `https://calendar.google.com/calendar/render?${new URLSearchParams({
        action: "TEMPLATE",
        text: `${names} — Wedding`,
        dates: `${stamp(start)}/${stamp(new Date(start.getTime() + 4 * 36e5))}`,
        location: [c.location.name, c.location.address]
          .filter(Boolean)
          .join(", "),
      })}`;
  return {
    first: c.couple.first,
    second: c.couple.second,
    blessing: (c.welcome.blessing || "").replace(/॥/g, "").trim(),
    firstParents: c.couple.firstParents || "",
    secondParents: c.couple.secondParents || "",
    date: {
      iso: c.countdown.date,
      day: w.day,
      month: w.month.toUpperCase(),
      year: w.year,
      weekday: w.weekday,
      time: w.time,
    },
    calendar,
    music: c.music || "",
    events: byDay(c.schedule.items).flatMap((day) =>
      day.items.map((item) => ({
        title: item.title,
        day: day.day,
        time: item.time || "",
        place: item.location || "",
      })),
    ),
    venue: {
      name: c.location.name,
      address: c.location.address,
      mapEmbed: c.location.mapEmbed,
      directions: c.location.directions,
    },
    hashtag: c.hashtag || "",
    welcomeTitle: (c.welcome.title || "").replace(/\n/g, " "),
    // the photo wall: each frame shows its gallery photo, else one of the couple's other photos (cover, story,
    // closing), so whichever photo they upload appears on the wall; empty = the design's sample photo
    photos: [0, 1, 2, 3].map(
      (i) =>
        c.gallery?.[i] ||
        [c.hero.photo, c.storyPhoto, c.closing.photo][i] ||
        "",
    ),
    dress: { title: c.dressCode.title, text: c.dressCode.text || "" },
    gifts: { title: c.gifts.title, text: c.gifts.text || "" },
    rsvpThanks: c.rsvp.success,
  };
}

/** Sends a message to the page in the frame (same site only). */
const post = (frame, message) =>
  frame?.contentWindow?.postMessage(
    { source: FROM_APP, ...message },
    window.location.origin,
  );

/** Runs `onMessage(type)` for messages from the page in this frame. */
function usePageMessages(frame, onMessage) {
  const handler = useRef(onMessage);
  handler.current = onMessage;
  useEffect(() => {
    const listen = (e) => {
      if (
        e.origin !== window.location.origin ||
        e.source !== frame.current?.contentWindow ||
        e.data?.source !== FROM_PAGE
      )
        return;
      handler.current(e.data.type);
    };
    window.addEventListener("message", listen);
    return () => window.removeEventListener("message", listen);
  }, [frame]);
}

/** The editor's live preview: the page from its first section, with the couple's details. */
export function HtmlInvitePage({ src, c }) {
  const frame = useRef(null);
  const content = htmlInviteContent(c);
  const latest = useRef(content);
  latest.current = content;
  usePageMessages(frame, (type) => {
    if (type === "ready")
      post(frame.current, { type: "content", data: latest.current });
  });
  const key = JSON.stringify(content);
  useEffect(() => {
    post(frame.current, { type: "content", data: latest.current });
  }, [key]);
  return (
    <iframe
      ref={frame}
      src={`${src}?embed&preview`}
      title={`Preview — ${c.couple.first} & ${c.couple.second}`}
      style={{
        display: "block",
        width: "100%",
        height: "calc(100vh - var(--sg-nav, 0px) - 84px)",
        minHeight: 560,
        border: 0,
        background: "#fdf1df",
      }}
    />
  );
}

/**
 * The page's opening. thumb: small on a gallery card, opening while `play` (the frame ignores the pointer, the card
 * is the link). Otherwise full-screen over the app; onDone once the opening has gone.
 */
export function HtmlInviteOpening({
  src,
  thumb = false,
  play = false,
  onDone,
}) {
  const frame = useRef(null);
  const ready = useRef(false);
  const playing = useRef(play);
  playing.current = play;
  usePageMessages(frame, (type) => {
    if (type === "ready") {
      ready.current = true;
      if (playing.current) post(frame.current, { type: "open" });
    }
    if (type === "opened" && !thumb) onDone?.();
  });
  useEffect(() => {
    if (thumb && ready.current)
      post(frame.current, { type: play ? "open" : "close" });
  }, [thumb, play]);
  return (
    <iframe
      ref={frame}
      src={`${src}?embed${thumb ? "&thumb" : ""}`}
      title="Wedding invitation opening"
      loading={thumb ? "lazy" : undefined}
      tabIndex={thumb ? -1 : undefined}
      aria-hidden={thumb || undefined}
      style={
        thumb
          ? {
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              border: 0,
              pointerEvents: "none",
            }
          : {
              position: "fixed",
              inset: 0,
              zIndex: 60,
              width: "100%",
              height: "100%",
              border: 0,
            }
      }
    />
  );
}
