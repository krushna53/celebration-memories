import type { CSSProperties, ReactNode } from "react";

import type { PreviewCeremony } from "@/lib/wedding-content";
import type { SayWords } from "@/lib/wedding-parts";
import { GUEST_KEYS, type PalaceGuestCard } from "./palace-v2";
import { rajasthaniFontVariables } from "./rajasthani-fonts";
import { RajasthaniEffects, RajasthaniIntro, RajasthaniTag } from "./rajasthani-v6-motion";
import styles from "./rajasthani-v6.module.css";

/**
 * Royal Rajasthani (wedding theme "rajasthani"): a palace-gate intro with a seal, a maroon jaali hero
 * in a cusped Rajput arch under a toran, the Jaipur skyline with a camel caravan, arched countdown,
 * family and ceremony cards, and a guest-details grid. Same event data as every other wedding design;
 * RSVP, memories and the gallery (children) sit between the guest details and the closing.
 */

const ARCH = (a: number, n: number, fill: string, double = false) => JSON.stringify({ a, n, fill, ...(double ? { double } : {}) });

/** Line icons from the design, by ceremony. */
const ICONS = {
  mehendi: <path d="M32 58c-11 0-18-8-18-18 0-13 13-21 18-34 4 9 10 15 10 24 0 7-5 11-10 11-4 0-7-3-7-7 0-3 3-5 5-5" />,
  mayra: <path d="M24 30c-7 4-10 10-10 15 0 8 8 13 18 13s18-5 18-13c0-5-3-11-10-15zM22 30h20M26 30v-4h12v4M32 24c-5 0-7-3-7-6 0-4 3-7 7-7s7 3 7 7c0 3-2 6-7 6zM25 22l-9-6M39 22l9-6M18 46h28" />,
  sangeet: <path d="M12 24c0-4 4-7 8-7h24c4 0 8 3 8 7v16c0 4-4 7-8 7H20c-4 0-8-3-8-7zM20 17l6 30 6-30 6 30 6-30M12 32h3M49 32h3" />,
  baraat: <><path d="M6 14c8 4 44 4 52 0M12 16l4 12 4-12M24 17l4 16 4-16M36 17l4 16 4-16M46 16l4 12 4-12" /><circle cx="16" cy="31" r="2" /><circle cx="28" cy="36" r="2" /><circle cx="40" cy="36" r="2" /><circle cx="50" cy="31" r="2" /><path d="M20 56h24M26 56v-8h12v8M32 48v-6" /></>,
  pheras: <path d="M32 40c-7-4-7-11 0-22 7 11 7 18 0 22zM32 36c-2-2-2-5 0-9 2 4 2 7 0 9zM10 42c4 11 40 11 44 0zM16 42h32M28 52l-4 6h16l-4-6" />,
} as const;
type CeremonyStyle = keyof typeof ICONS;

/** Which icon and colour a ceremony gets, from its key or name. */
function ceremonyStyle(ceremony: PreviewCeremony, index: number): CeremonyStyle {
  const text = `${ceremony.key} ${ceremony.name}`.toLowerCase();
  if (/mehendi|mehndi|haldi|pithi|tel|ban/.test(text)) return "mehendi";
  if (/mayra|mameru|bhaat|tilak|sagan|roka|engage|sagai/.test(text)) return "mayra";
  if (/sangeet|music|cocktail|reception|dinner|party/.test(text)) return "sangeet";
  if (/baraat|toran|ghodi|procession|milni/.test(text)) return "baraat";
  if (/phera|vivah|wedding|shaadi|lagna|anand|mandap|muhurat/.test(text)) return "pheras";
  return (["mehendi", "mayra", "sangeet", "baraat", "pheras"] as const)[index % 5]!;
}

/** "Friday, 26 November 2027 · 3:00 PM" → { day: "FRIDAY · 26 NOVEMBER", time: "3:00 PM" }. */
function splitWhen(when: string) {
  const [datePart = "", ...rest] = when.split(" · ");
  const match = /^([A-Za-z]+),?\s+(\d{1,2}\s+[A-Za-z]+)(?:\s+\d{4})?$/.exec(datePart.trim());
  if (!match || !rest.length) return { day: match ? `${match[1]} · ${match[2]}`.toUpperCase() : "", time: match ? rest.join(" · ") : when };
  return { day: `${match[1]} · ${match[2]}`.toUpperCase(), time: rest.join(" · ") };
}

/** "Counting down to the wedding" → "Counting down to the <i>wedding</i>": the design's gold last word. */
function goldLast(title: string, foil = false) {
  const words = title.trim().split(/\s+/);
  const last = words.pop() ?? "";
  return <>{words.join(" ")}{words.length ? " " : ""}<i className={foil ? "foil" : undefined}>{last}</i></>;
}

/** Where each countdown unit's word is kept (lib/wedding-parts.ts). */
const UNIT_KEYS = { d: "wDays", h: "wHours", m: "wMinutes", s: "wSeconds" } as const;
const COUNT_WORDS = ["", "ONE DAY", "TWO DAYS", "THREE DAYS", "FOUR DAYS", "FIVE DAYS", "SIX DAYS", "SEVEN DAYS"];

function GoldDefs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
      <defs>
        <linearGradient id="rr-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8C6A2F" /><stop offset=".35" stopColor="#E3C680" />
          <stop offset=".6" stopColor="#A57F3A" /><stop offset="1" stopColor="#D9B86E" />
        </linearGradient>
        <symbol id="rr-camel" viewBox="0 0 100 80"><g fill="url(#rr-gold)"><path d="M14 44C14 36 22 30 30 28C35 17 50 15 56 26C60 32 64 34 68 32C72 30 74 24 76 18C77 12 80 8 86 8L85 5L88 7C91 8 94 10 94 13C94 15 91 16 88 15C85 15 83 17 82 21C80 30 78 40 72 46L71 78L68 78L67 53L65 78L62 78L62 51C55 53 40 53 34 51L32 78L29 78L28 53L25 78L22 78L22 50C18 49 16 52 15 58L13 58C12 52 13 48 14 44Z" /></g><path d="M37 25c6-4 15-4 19 1l-1 7c-5-3-12-3-17-1z" fill="#6E1424" stroke="#F1DA9A" strokeWidth=".8" /><path d="M40 33v7M53 32v7" stroke="#F1DA9A" strokeWidth="1.2" /></symbol>
        <symbol id="rr-camel-rider" viewBox="0 0 100 80"><g fill="url(#rr-gold)"><path d="M14 44C14 36 22 30 30 28C35 17 50 15 56 26C60 32 64 34 68 32C72 30 74 24 76 18C77 12 80 8 86 8L85 5L88 7C91 8 94 10 94 13C94 15 91 16 88 15C85 15 83 17 82 21C80 30 78 40 72 46L71 78L68 78L67 53L65 78L62 78L62 51C55 53 40 53 34 51L32 78L29 78L28 53L25 78L22 78L22 50C18 49 16 52 15 58L13 58C12 52 13 48 14 44Z" /></g><path d="M37 25c6-4 15-4 19 1l-1 7c-5-3-12-3-17-1z" fill="#6E1424" stroke="#F1DA9A" strokeWidth=".8" /><path d="M40 33v7M53 32v7" stroke="#F1DA9A" strokeWidth="1.2" /><path d="M42 27c0-7 2-11 5-11s5 4 5 11z" fill="#4A0E19" /><circle cx="47" cy="12" r="3.3" fill="#4A0E19" /><path d="M43.5 10.5c1.5-3.5 8-3.5 7.5 0.5" fill="none" stroke="#C98F86" strokeWidth="2.6" strokeLinecap="round" /></symbol>
      </defs>
    </svg>
  );
}

function Caravan({ still = false }: { still?: boolean }) {
  return (
    <div className={`caravan${still ? " still" : ""}`} aria-hidden="true">
      <div className="train">
        <svg viewBox="0 0 100 80"><use href="#rr-camel" /></svg>
        <svg viewBox="0 0 100 80"><use href="#rr-camel" /></svg>
        <svg viewBox="0 0 100 80"><use href="#rr-camel-rider" /></svg>
      </div>
      <div className="dune" />
    </div>
  );
}

const Lotus = ({ style }: { style?: CSSProperties }) => (
  <svg className="lotus ico" viewBox="0 0 64 40" style={style} aria-hidden="true"><path d="M32 36c-4-6-4-14 0-24 4 10 4 18 0 24zM32 36c-8-2-14-8-17-17 9 2 15 8 17 17zM32 36c8-2 14-8 17-17-9 2-15 8-17 17zM10 38h44" /></svg>
);

const GUEST_ICONS: Record<PalaceGuestCard["key"], ReactNode> = {
  venue: <><path d="M32 58S14 40 14 26a18 18 0 0 1 36 0c0 14-18 32-18 32z" /><circle cx="32" cy="26" r="6" /></>,
  dress: <><path d="M22 8l-12 8 6 10 6-4v34h20V22l6 4 6-10-12-8c-2 5-6 8-10 8s-8-3-10-8z" /><circle cx="28" cy="34" r="1.5" /><circle cx="36" cy="40" r="1.5" /><circle cx="28" cy="46" r="1.5" /><circle cx="36" cy="30" r="1.5" /></>,
  gift: <path d="M32 54c-8-6-20-14-20-26 0-6 4-10 10-10 4 0 8 3 10 7 2-4 6-7 10-7 6 0 10 4 10 10 0 12-12 20-20 26z" />,
  accommodation: <path d="M8 50V20M8 38h48v12M56 50V34c0-5-4-8-9-8H28v12M16 32a5 5 0 1 0 0-.1" />,
  travel: <path d="M8 40l48-18-14 30-8-12-12 6 2-10zM34 40l22-18" />,
  notes: <><circle cx="32" cy="32" r="22" /><path d="M32 28v16M32 20v1" /></>,
};

export type RajasthaniV6Props = {
  say: SayWords;
  title: string;
  blessing?: string;
  bride?: string;
  groom?: string;
  intro: string;
  date: string | null;
  startAt?: string;
  venueName?: string | null;
  hashtag?: string;
  showIntro: boolean;
  countdown: { date: string; title: string } | null;
  welcome: { kicker: string; title: string; message?: string | null; brideParents?: string; groomParents?: string } | null;
  schedule: PreviewCeremony[];
  scheduleTitle: string;
  explore: { href: string; label: string } | null;
  guestTitle: string;
  guestCards: PalaceGuestCard[];
  closing?: string;
  children?: ReactNode;
};

export function RajasthaniV6({ say, title, blessing, bride, groom, intro, date, venueName, hashtag, showIntro, countdown, welcome, schedule, scheduleTitle, explore, guestTitle, guestCards, closing, children }: RajasthaniV6Props) {
  const brideName = bride?.trim(), groomName = groom?.trim();
  const initial = (name?: string) => name?.match(/\p{L}|\p{N}/u)?.[0]?.toUpperCase() ?? "";
  const [nameA, nameB] = brideName || groomName ? [brideName || "", groomName || ""] : title.split(/\s*&\s*/) as [string, string?];
  const coupleLine = [nameA, nameB].filter(Boolean).join(" & ");
  const place = venueName?.trim() ? venueName.trim().split(/\s*,\s*/).join(" · ").toUpperCase() : "";
  const days = new Set(schedule.map((c) => splitWhen(c.time).day).filter(Boolean)).size;
  const fontAndRoot = `${styles.root} ${rajasthaniFontVariables}`;
  const invocation = blessing || "|| Shri Ganeshaya Namah ||";
  const tag = hashtag ? <RajasthaniTag hashtag={hashtag} hint={say("wCopy")} /> : null;

  return (
    <>
      <div className={fontAndRoot} data-rr-root="">
        <GoldDefs />
        {showIntro && <RajasthaniIntro invocation={invocation} welcome={say("wWelcomeCall")} hint={say("wOpenHint")} skip={say("wSkip")} names={coupleLine || title}
          monogram={[initial(nameA) || "♥", initial(nameB) || "♥"]} />}

        <header className="hero" data-edit-section="hero">
          <div className="toran"><ul /></div>
          <div className="window reveal" data-arch={ARCH(0.5, 12, "#F7EFE1", true)}>
            <svg className="frame" aria-hidden="true" />
            <div className="in">
              <Lotus />
              <p className="shri hi" data-edit="blessing">{invocation}</p>
              {intro && <p className="invite" data-edit="heroIntro">{intro}</p>}
              <h1 className="names" data-edit="@names">{nameA}{nameB && <><span className="amp foil">&amp;</span>{nameB}</>}</h1>
              <div className="orn">✦</div>
              {date && <p className="date" data-edit="startAt coverDate dateFormat">{date}</p>}
              {place && <p className="place label" data-edit="venueName">{place}</p>}
              {tag}{tag && <br />}
              {explore && <a data-edit="exploreLabel" href={explore.href} className="btn">{explore.label.toUpperCase()}</a>}
            </div>
          </div>
          <svg className="skyline" data-sky="" aria-hidden="true" />
          <Caravan />
        </header>
        <div className="band" />

        {countdown && (
          <section className="count" id="countdown">
            <div className="head"><p className="label" data-edit="wSaveDate">{say("wSaveDate")}</p><h2 data-edit="countdownTitle">{goldLast(countdown.title, true)}</h2></div>
            <div className="cd" data-rr-countdown={countdown.date}>
              {(["d", "h", "m", "s"] as const).map((unit) => (
                <div key={unit} data-arch={ARCH(0.7, 6, "rgba(247,239,225,.05)")}><svg className="frame" aria-hidden="true" />
                  <div className="in"><strong data-unit={unit} data-edit={unit === "d" ? "startAt" : undefined} data-edit-at="left">{unit === "d" ? "0" : "00"}</strong><small data-edit={UNIT_KEYS[unit]} data-edit-at="below">{say(UNIT_KEYS[unit])}</small></div>
                </div>
              ))}
            </div>
          </section>
        )}
        {countdown && <div className="band" />}

        {welcome && (
          <section className="welcome lt" id="welcome">
            <div className="wrap">
              <div className="head reveal"><p className="label" data-edit="welcomeKicker">{welcome.kicker.toUpperCase()}</p><h2 data-edit="welcomeTitle">{goldLast(welcome.title)}</h2></div>
              {welcome.message && <p className="big reveal" data-edit="wishMessage">{welcome.message}</p>}
              {(welcome.brideParents || welcome.groomParents) && (
                <div className={`families${welcome.brideParents && welcome.groomParents ? "" : " one"}`}>
                  {welcome.brideParents && <div className="fam reveal" data-arch={ARCH(0.55, 10, "#FBF6EC", true)}><svg className="frame" aria-hidden="true" />
                    <div className="in"><p className="label" data-edit="wBride">{say("wBride")}</p><h3 data-edit="@names">{brideName || nameA || "The Bride"}</h3><p data-edit="brideParents wDaughterOf">{say("wDaughterOf")} {welcome.brideParents}</p></div></div>}
                  {welcome.brideParents && welcome.groomParents && <div className="mid foil" aria-hidden="true">&amp;</div>}
                  {welcome.groomParents && <div className="fam reveal" data-arch={ARCH(0.55, 10, "#FBF6EC", true)}><svg className="frame" aria-hidden="true" />
                    <div className="in"><p className="label" data-edit="wGroom">{say("wGroom")}</p><h3 data-edit="@names">{groomName || nameB || "The Groom"}</h3><p data-edit="groomParents wSonOf">{say("wSonOf")} {welcome.groomParents}</p></div></div>}
                </div>
              )}
            </div>
          </section>
        )}

        {schedule.length > 0 && (
          <section className="cere" id="ceremonies">
            <div className="wrap">
              <div className="head reveal">
                <p className="label" data-edit="wDaysLine">{say("wDaysLine", days > 1 && days < COUNT_WORDS.length ? `${COUNT_WORDS[days]} OF CELEBRATION` : "THE CELEBRATIONS")}</p>
                <h2 data-edit="scheduleTitle">{goldLast(scheduleTitle)}</h2>
              </div>
              <div className="cards">
                {schedule.map((ceremony, index) => {
                  const look = ceremonyStyle(ceremony, index);
                  const when = splitWhen(ceremony.time);
                  return (
                    <div key={ceremony.key} data-ceremony={index} className={`card ${look} reveal`} data-arch={ARCH(0.5, 8, "#F7EFE1", true)}><svg className="frame" aria-hidden="true" />
                      <div className="in">
                        <svg className="ico" viewBox="0 0 64 64" aria-hidden="true">{ICONS[look]}</svg>
                        {when.day && <p className="day" data-edit="@time">{when.day}</p>}
                        <h3 data-edit="@name">{ceremony.name}</h3><p className="dots" aria-hidden="true">● ● ●</p>
                        {(when.time || ceremony.venue) && <p className="meta" data-edit="@venue @time">{when.time && <b>{when.time}</b>}{when.time && ceremony.venue && <br />}{ceremony.venue}</p>}
                        {ceremony.details && <p className="desc" data-edit="@details">{ceremony.details}</p>}
                        {ceremony.dressCode && <p className="dress" data-edit="@dressCode wDress">{say("wDress")} {ceremony.dressCode}</p>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}
        {schedule.length > 0 && <div className="band" />}

        {guestCards.length > 0 && (
          <section className="guests lt" id="guest-details">
            <div className="wrap">
              <div className="head reveal"><p className="label" data-edit="wGuests">{say("wGuests")}</p><h2 data-edit="guestDetailsTitle">{goldLast(guestTitle)}</h2></div>
              <div className="grid">
                {guestCards.map((card) => (
                  <div key={card.key} className="info reveal">
                    <svg className="ico" viewBox="0 0 64 64" aria-hidden="true">{GUEST_ICONS[card.key]}</svg>
                    <h3 data-edit={GUEST_KEYS[card.key].title}>{card.title}</h3>
                    {card.lines.filter(Boolean).map((line, i) => <p key={i} data-edit={GUEST_KEYS[card.key].text} className={i ? "sm" : undefined}>{line}</p>)}
                    {card.key === "dress" && <div className="swatch" aria-hidden="true">{["#4A0E19", "#B0532E", "#C98F86", "#B8914A", "#1F4E4A"].map((c) => <span key={c} style={{ background: c }} />)}</div>}
                    {card.link && <a data-edit="directionsLabel venueMap" target="_blank" rel="noreferrer" href={card.link.href}>{card.link.label.toUpperCase()}</a>}
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}
      </div>

      {children && <div style={{ background: "#F7EFE1" }}>{children}</div>}

      <div className={fontAndRoot} data-rr-root="">
        <footer data-edit-section="closing">
          <Lotus style={{ marginBottom: 18 }} />
          <p className="hi foil" data-edit="wWelcomeCall">{say("wWelcomeCall")}</p>
          <p className="it" data-edit="closing">{closing?.trim() || "With love and folded hands, we look forward to celebrating with you."}</p>
          <h3 data-edit="@names">{nameA}{nameB && <> <i className="foil">&amp;</i> {nameB}</>}</h3>
          {tag && <p className="label" data-edit="wTagLine" style={{ marginTop: 38, color: "rgba(247,239,225,.6)" }}>{say("wTagLine")}</p>}
          {tag}
          <svg className="skyline" data-sky="" aria-hidden="true" />
          <Caravan still />
        </footer>
      </div>
      <RajasthaniEffects />
    </>
  );
}
