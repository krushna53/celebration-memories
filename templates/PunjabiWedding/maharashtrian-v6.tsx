import type { ReactNode } from "react";

import { parseCeremonyWhen } from "@/lib/regional-invite/from-wedding";
import { utcIsoToZonedInputValue } from "@/lib/timezone";
import type { PreviewCeremony } from "@/lib/wedding-content";
import { maharashtrianFontVariables } from "./maharashtrian-fonts";
import { MaharashtrianEffects, MaharashtrianIntro } from "./maharashtrian-v6-motion";
import styles from "./maharashtrian-v6.module.css";
import type { SayWords } from "@/lib/wedding-parts";
import { GUEST_KEYS, type PalaceGuestCard } from "./palace-v2";
import { RajasthaniTag } from "./rajasthani-v6-motion";

/**
 * Maharashtrian Tradition (wedding theme "maharashtrian"): the antarpat intro, a paithani photo
 * beside a framed invitation, a countdown on paithani silk, kalash family cards, the karyakram with
 * a sanskar-bharati rangoli per ceremony (the muhurta highlighted), guest cards under a zari border
 * and a framed closing. Same event data as every other wedding design; RSVP, memories and the
 * gallery (children) sit between the guest cards and the closing.
 */

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** Where each countdown unit's word is kept (lib/wedding-parts.ts). */
const UNIT_KEYS = { d: "wDays", h: "wHours", m: "wMinutes", s: "wSeconds" } as const;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "11:15" → "11:15 AM" */
function clock(hhmm: string) {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** "2027-11-26" → { weekday: "Friday", short: "Fri · 26 Nov" } */
function dayOf(date: string) {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]!;
  return { weekday, short: `${weekday.slice(0, 3)} · ${d} ${MONTHS[m - 1]!.slice(0, 3)}` };
}

const RANGOLI_COLOURS = [["#B11E2B", "#E8B22E", "#1E5B45"], ["#E8B22E", "#F28C28", "#B11E2B"], ["#4B1740", "#C86A9B", "#E8B22E"], ["#B11E2B", "#E8B22E", "#4B1740"], ["#1E5B45", "#6E9B3A", "#E8B22E"]] as const;

/** Sanskar-bharati style rangoli: three rings of petals and a ring of dots. */
function Rangoli({ index }: { index: number }) {
  const [a, b, c] = RANGOLI_COLOURS[index % RANGOLI_COLOURS.length]!;
  return (
    <svg className="rg" viewBox="0 0 120 120" aria-hidden="true">
      {Array.from({ length: 12 }, (_, k) => <path key={`o${k}`} d="M60 60C52 44 54 26 60 14C66 26 68 44 60 60Z" fill={c} opacity=".9" transform={`rotate(${k * 30 + 15} 60 60)`} />)}
      {Array.from({ length: 8 }, (_, k) => <path key={`m${k}`} d="M60 60C54 50 55 38 60 30C65 38 66 50 60 60Z" fill={a} transform={`rotate(${k * 45} 60 60)`} />)}
      {Array.from({ length: 8 }, (_, k) => <path key={`i${k}`} d="M60 60C56 54 57 47 60 42C63 47 64 54 60 60Z" fill={b} transform={`rotate(${k * 45 + 22.5} 60 60)`} />)}
      <circle cx="60" cy="60" r="8" fill="#FBF4E6" /><circle cx="60" cy="60" r="4.5" fill={a} />
      {Array.from({ length: 24 }, (_, k) => {
        const t = (k * 15 * Math.PI) / 180;
        return <circle key={`d${k}`} cx={(60 + Math.cos(t) * 54).toFixed(1)} cy={(60 + Math.sin(t) * 54).toFixed(1)} r="1.8" fill={k % 2 ? b : a} />;
      })}
    </svg>
  );
}

const Kalash = () => (
  <svg className="kal" viewBox="0 0 64 64" aria-hidden="true"><g fill="none" stroke="#C9A24B" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M22 30c-7 4-10 10-10 15 0 8 9 13 20 13s20-5 20-13c0-5-3-11-10-15zM20 30h24M26 30v-4h12v4M32 24c-5 0-8-3-8-7 0-4 4-7 8-7s8 3 8 7c0 4-3 7-8 7zM25 22l-10-6M39 22l10-6M16 46h32" />
    <circle cx="32" cy="44" r="3" fill="#B11E2B" stroke="none" /></g></svg>
);

const GUEST_ICONS: Record<PalaceGuestCard["key"], ReactNode> = {
  venue: <><path d="M32 58S14 40 14 26a18 18 0 0 1 36 0c0 14-18 32-18 32z" /><circle cx="32" cy="26" r="6" /></>,
  dress: <path d="M14 22c0-8 8-14 18-14s18 6 18 14c-6 4-30 4-36 0zM14 22c2 6 4 10 18 10s16-4 18-10M44 14c6-2 10 2 12 8-4 0-8-2-12-4" />,
  gift: <path d="M32 54c-8-6-20-14-20-26 0-6 4-10 10-10 4 0 8 3 10 7 2-4 6-7 10-7 6 0 10 4 10 10 0 12-12 20-20 26z" />,
  accommodation: <path d="M8 50V20M8 38h48v12M56 50V34c0-5-4-8-9-8H28v12M16 32a5 5 0 1 0 0-.1" />,
  travel: <path d="M8 40l48-18-14 30-8-12-12 6 2-10zM34 40l22-18" />,
  notes: <><circle cx="32" cy="32" r="22" /><path d="M32 28v16M32 20v1" /></>,
};

/** "Counting down to the wedding" → "Counting down to the <i>wedding</i>" */
function goldLast(title: string) {
  const words = title.trim().split(/\s+/);
  const last = words.pop() ?? "";
  return <>{words.join(" ")}{words.length ? " " : ""}<i>{last}</i></>;
}

const firstWord = (name: string) => name.trim().split(/\s+/)[0] ?? "";
const restWords = (name: string) => name.trim().split(/\s+/).slice(1).join(" ");

export type MaharashtrianV6Props = {
  say: SayWords;
  title: string;
  blessing?: string;
  /** The date in the couple's own words, instead of the weekday and date. */
  coverDate?: string;
  bride?: string;
  groom?: string;
  intro: string;
  startAt?: string;
  timezone?: string;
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

export function MaharashtrianV6({ say, title, blessing, coverDate, bride, groom, intro, startAt, timezone, venueName, hashtag, showIntro, countdown, welcome, schedule, scheduleTitle, explore, guestTitle, guestCards, closing, children }: MaharashtrianV6Props) {
  const [titleA = "", titleB = ""] = title.split(/\s*&\s*/);
  const nameA = bride?.trim() || titleA, nameB = groom?.trim() || titleB;
  const firstA = firstWord(nameA), firstB = firstWord(nameB);
  const places = venueName?.trim() ? venueName.trim().split(/\s*,\s*/).filter(Boolean) : [];

  // The wedding day and muhurta in the event's own timezone
  const local = startAt ? utcIsoToZonedInputValue(startAt, timezone || "Asia/Kolkata") : "";
  const mainDate = /^\d{4}-\d{2}-\d{2}/.test(local) ? local.slice(0, 10) : null;
  const [y, m, d] = mainDate ? mainDate.split("-").map(Number) as [number, number, number] : [0, 0, 0];
  const weekday = mainDate ? dayOf(mainDate).weekday : "";
  const longDate = mainDate ? `${d} ${MONTHS[m - 1]} ${y}` : "";
  const muhurta = mainDate ? clock(local.slice(11, 16)) : "";

  const entries = schedule.map((ceremony) => {
    const parsed = parseCeremonyWhen(ceremony.time);
    return { ceremony, date: parsed.date, time: parsed.date ? parsed.time ?? "" : ceremony.time };
  });
  const sameDay = entries.filter((e) => e.date && e.date === mainDate);
  const main = sameDay.find((e) => /lagna|lagn|vivah|wedding|shaadi|muhurt|pheras|saptapadi/i.test(`${e.ceremony.key} ${e.ceremony.name}`)) ?? sameDay[0];
  const tag = hashtag ? <RajasthaniTag hashtag={hashtag} hint={say("wCopy")} /> : null;
  const rootClass = `${styles.root} ${maharashtrianFontVariables}`;
  const invocation = blessing || "|| Shri Ganeshaya Namah ||";
  const surnameA = restWords(nameA) || firstA, surnameB = restWords(nameB) || firstB;

  return (
    <>
      <div className={rootClass} data-mh-root="">
        {showIntro && <MaharashtrianIntro invocation={invocation} chant={say("wChant")} words={{ before1: say("wBefore1"), before2: say("wBefore2"), hint: say("wOpenHint"), skip: say("wSkip") }} bride={firstA || "Bride"} groom={firstB || "Groom"}
          names={[nameA, nameB].filter(Boolean).join(" & ") || title} />}

        <header className="hero2" data-edit-section="hero">
          <div className="ph" data-edit="sceneArt" data-edit-at="corner" role="img" aria-label="Paithani saree with marigold garlands and mango leaves"><i /></div>
          <div className="txt">
            <div className="frame reveal">
              <p className="shri" data-edit="blessing">{invocation}</p>
              <h1 className="shubh" data-edit="wShubhVivah">{say("wShubhVivah")}</h1>
              {intro && <p className="lead" data-edit="heroIntro">{intro}</p>}
              <div className="names">
                <div className="nm"><small data-edit="wBefore1">{say("wBefore1")}</small><b data-edit="@names" className={firstA.length > 8 ? "long" : undefined}>{firstA}</b>{restWords(nameA) && <span data-edit="@names">{restWords(nameA)}</span>}</div>
                {nameB && <div className="knot">&amp;</div>}
                {nameB && <div className="nm"><small data-edit="wBefore2">{say("wBefore2")}</small><b data-edit="@names" className={firstB.length > 8 ? "long" : undefined}>{firstB}</b>{restWords(nameB) && <span data-edit="@names">{restWords(nameB)}</span>}</div>}
              </div>
              {mainDate && (
                <div className="datebox">
                  <div>{coverDate ? <b data-edit="startAt coverDate dateFormat">{coverDate}</b> : <><small data-edit="startAt">{weekday}</small><b data-edit="startAt coverDate dateFormat">{longDate}</b></>}</div>
                  <div><small data-edit="wMuhurta">{say("wMuhurta")}</small><b data-edit="startAt">{muhurta}</b></div>
                </div>
              )}
              {tag && <div>{tag}</div>}
              {explore && <a data-edit="exploreLabel" href={explore.href} className="btn" style={tag ? undefined : { marginTop: 28 }}>{explore.label}</a>}
            </div>
            {places.length > 0 && <span className="side" data-edit="venueName" data-edit-at="below">{places.join(" · ").toUpperCase()}</span>}
          </div>
        </header>
        <div className="zband" />

        {countdown && (
          <section className="cdx" id="countdown">
            <div className="bg" data-edit="sceneArt" data-edit-at="corner" aria-hidden="true" />
            <div className="wrap">
              <div className="head reveal" style={{ marginBottom: 44 }}><span className="mr" data-edit="wMuhurta">{say("wMuhurta")}</span><p className="lbl" data-edit="wUntil">{say("wUntil")}</p><h2 data-edit="countdownTitle">{goldLast(countdown.title)}</h2></div>
              <div className="cdgrid reveal" data-mh-countdown={countdown.date}>
                {(["d", "h", "m", "s"] as const).map((unit) => (
                  <div key={unit}><strong data-unit={unit} data-edit={unit === "d" ? "startAt" : undefined} data-edit-at="left">{unit === "d" ? "0" : "00"}</strong><small data-edit={UNIT_KEYS[unit]} data-edit-at="below">{say(UNIT_KEYS[unit])}</small></div>
                ))}
              </div>
              {mainDate && <p className="cdnote reveal" data-edit="startAt venueName">{[`${weekday}, ${longDate}`, muhurta, places[0]].filter(Boolean).join(" · ")}</p>}
            </div>
          </section>
        )}
        {countdown && <div className="zband" />}

        {welcome && (
          <section className="welcome" id="welcome">
            <div className="wrap">
              <div className="head reveal"><span className="mr" data-edit="wNimantran">{say("wNimantran")}</span><p className="lbl" data-edit="welcomeKicker">{welcome.kicker}</p><h2 data-edit="welcomeTitle">{goldLast(welcome.title)}</h2></div>
              {welcome.message && <p className="big reveal" data-edit="wishMessage">{welcome.message}</p>}
              {(welcome.brideParents || welcome.groomParents) && (
                <div className={`fams${welcome.brideParents && welcome.groomParents ? "" : " one"}`}>
                  {welcome.brideParents && <div className="fam reveal"><Kalash /><span className="mr" data-edit="wBride">{say("wBride")}</span><h3 data-edit="@names">{nameA || "The Bride"}</h3><p data-edit="brideParents wDaughterOf">{say("wDaughterOf")} {welcome.brideParents}</p></div>}
                  {welcome.groomParents && <div className="fam reveal"><Kalash /><span className="mr" data-edit="wGroom">{say("wGroom")}</span><h3 data-edit="@names">{nameB || "The Groom"}</h3><p data-edit="groomParents wSonOf">{say("wSonOf")} {welcome.groomParents}</p></div>}
                </div>
              )}
            </div>
          </section>
        )}

        {entries.length > 0 && (
          <section className="cere" id="ceremonies">
            <div className="wrap">
              <div className="head reveal"><span className="mr" data-edit="wOrder">{say("wOrder")}</span><h2 data-edit="scheduleTitle">{goldLast(scheduleTitle)}</h2></div>
              <div className="list">
                {entries.map((entry, i) => {
                  const isMain = entry === main;
                  return (
                    <div key={entry.ceremony.key} data-ceremony={i} className={`row${isMain ? " main" : ""} reveal`}>
                      <Rangoli index={i} />
                      <div className="when">{entry.time && <b data-edit="@time">{entry.time}</b>}{entry.date && <small data-edit="@time">{dayOf(entry.date).short}</small>}{isMain && say("wMain") && <span className="muhurta" data-edit="wMain">{say("wMain")}</span>}</div>
                      <div className="what"><h3 data-edit="@name">{entry.ceremony.name}</h3>{entry.ceremony.venue && <p className="pl" data-edit="@venue">{entry.ceremony.venue}</p>}
                        {entry.ceremony.details && <p className="d" data-edit="@details">{entry.ceremony.details}</p>}
                        {entry.ceremony.dressCode && <p className="dress" data-edit="@dressCode wDress">{say("wDress")} {entry.ceremony.dressCode}</p>}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {guestCards.length > 0 && (
          <section className="guests" id="guest-details">
            <div className="wrap">
              <div className="head reveal"><span className="mr" data-edit="wGuestsCall">{say("wGuestsCall")}</span><p className="lbl" data-edit="wGuests">{say("wGuests")}</p><h2 data-edit="guestDetailsTitle">{goldLast(guestTitle)}</h2></div>
              <div className="grid">
                {guestCards.map((card) => (
                  <div key={card.key} className="info reveal"><div className="top" />
                    <svg className="ic" viewBox="0 0 64 64" aria-hidden="true">{GUEST_ICONS[card.key]}</svg>
                    <h3 data-edit={GUEST_KEYS[card.key].title}>{card.title}</h3>
                    {card.lines.filter(Boolean).map((line, j) => <p key={j} data-edit={GUEST_KEYS[card.key].text} className={j ? "sm" : undefined}>{line}</p>)}
                    {card.key === "dress" && <div className="sw" aria-hidden="true">{["#4B1740", "#1E5B45", "#B11E2B", "#E8B22E", "#C86A9B"].map((c) => <span key={c} style={{ background: c }} />)}</div>}
                    {card.link && <a data-edit="directionsLabel venueMap" target="_blank" rel="noreferrer" href={card.link.href}>{card.link.label.toUpperCase()}</a>}
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}
      </div>

      {children && <div style={{ background: "#FBF4E6" }}>{children}</div>}

      <div className={rootClass} data-mh-root="">
        <div className="zband" />
        <footer className="ft" data-edit-section="closing">
          <div className="ftframe reveal">
            <p className="mr ftkicker" data-edit="wAgrah">{say("wAgrah")}</p>
            <p className="ftit" data-edit="closing">{closing?.trim() || "With love and folded hands, we look forward to celebrating with you."}</p>
            <div className="ftorn" aria-hidden="true"><b /><span>❁</span><b /></div>
            <h3 data-edit="@names">{nameA}{nameB && <> <em>&amp;</em> {nameB}</>}</h3>
            {tag && <p className="ftsub" data-edit="wTagLine">{say("wTagLine")}</p>}
            {tag}
          </div>
          <div className="ftbar" data-edit="@names startAt">
            {surnameA && <span>{surnameA}</span>}
            {mainDate && <><i>·</i><span>{`${String(d).padStart(2, "0")} · ${String(m).padStart(2, "0")} · ${y}`}</span></>}
            {surnameB && <><i>·</i><span>{surnameB}</span></>}
          </div>
        </footer>
      </div>
      <MaharashtrianEffects />
    </>
  );
}
