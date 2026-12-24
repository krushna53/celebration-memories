import type { ReactNode } from "react";

import { parseCeremonyWhen } from "@/lib/regional-invite/from-wedding";
import { utcIsoToZonedInputValue } from "@/lib/timezone";
import type { PreviewCeremony } from "@/lib/wedding-content";
import { christianFontVariables } from "./christian-fonts";
import { ChristianEffects, ChristianIntro } from "./christian-v4-motion";
import styles from "./christian-v4.module.css";
import type { SayWords } from "@/lib/wedding-parts";
import { GUEST_KEYS, type PalaceGuestCard } from "./palace-v2";
import { RajasthaniTag } from "./rajasthani-v6-motion";

/**
 * Christian Elegance (wedding theme "christian"): a ribbon-tied card intro, the invitation laid flat
 * on linen with its envelope, stamp, postmark, eucalyptus and wax seal, a save-the-date calendar
 * with the countdown, a welcome letter, the order of celebrations on a timeline and numbered guest
 * notes. Same event data as every other wedding design; RSVP, memories and the gallery (children)
 * sit between the guest notes and the closing.
 */

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const ROMAN_MONTHS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const NUMERALS = ["i.", "ii.", "iii.", "iv.", "v.", "vi.", "vii.", "viii."];
/** Where each countdown unit's word is kept (lib/wedding-parts.ts). */
const UNIT_KEYS = { d: "wDays", h: "wHours", m: "wMinutes", s: "wSeconds" } as const;
const COUNT_WORDS = ["", "One day", "Two days", "Three days", "Four days", "Five days", "Six days", "Seven days"];

/** Line icons from the design: anointing bowl, candles, church, toasting glasses. */
const ICONS = {
  roce: <path d="M12 34h40a20 20 0 0 1-40 0zM18 34c2-6 8-9 14-9s12 3 14 9M32 8c-4 6-4 10 0 12 4-2 4-6 0-12z" />,
  dinner: <path d="M22 56V26h6v30zM36 56V20h6v36zM25 26c-3-3-1-6 0-9 2 3 4 6 0 9zM39 20c-3-3-1-6 0-9 2 3 4 6 0 9zM14 56h36" />,
  church: <><path d="M32 4v10M28 8h8M18 32l14-14 14 14M21 30v26h22V30M28 56v-9a4 4 0 0 1 8 0v9M14 56h36" /><circle cx="32" cy="37" r="3" /></>,
  toast: <path d="M18 16h11l-1 16a4.5 4.5 0 0 1-9 0zM23.5 36.5V52M18 52h11M35 16h11l-1 16a4.5 4.5 0 0 1-9 0zM40.5 36.5V52M35 52h11M32 4v6M24 7l2 3M40 7l-2 3" />,
} as const;

function ceremonyIcon(ceremony: PreviewCeremony) {
  const text = `${ceremony.key} ${ceremony.name}`.toLowerCase();
  if (/mass|church|vow|wedding|nuptial|ceremony|marriage|blessing/.test(text)) return ICONS.church;
  if (/reception|party|toast|cocktail|dance/.test(text)) return ICONS.toast;
  if (/roce|haldi|anoint|bath|ross/.test(text)) return ICONS.roce;
  return ICONS.dinner;
}

/** "Friday, 26 November 2027 · 4:00 PM" → { date: "2027-11-26", day: "Friday, 26 November", time: "4:00 pm" }. */
function when(text: string) {
  const parsed = parseCeremonyWhen(text);
  const [datePart = "", ...rest] = text.split(" · ");
  const day = parsed.date ? datePart.replace(/,?\s+\d{4}\s*$/, "").trim() : "";
  const time = (parsed.date ? rest.join(" · ") || parsed.time || "" : text).trim();
  return { date: parsed.date, day, time: /\b[AP]M\b/.test(time) ? time.replace(/\b([AP])M\b/g, (_, l: string) => `${l.toLowerCase()}m`) : time };
}

const firstWord = (name: string) => name.trim().split(/\s+/)[0] ?? "";
const restWords = (name: string) => name.trim().split(/\s+/).slice(1).join(" ");
const initial = (name: string) => name.match(/\p{L}|\p{N}/u)?.[0]?.toUpperCase() ?? "";

function Calendar({ words, year, month, day, events }: { words: string; year: number; month: number; day: number; events: Set<number> }) {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const length = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: (number | null)[] = [...Array<null>(first).fill(null), ...Array.from({ length }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
  return (
    <div className="cal paper reveal">
      <span className="heart" data-edit="wWeDo">{words}</span>
      <div className="mon" data-edit="startAt">{MONTHS[month - 1]}</div><p className="cap yr" data-edit="startAt">{year}</p>
      <table>
        <thead><tr>{["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <th key={i}>{d}</th>)}</tr></thead>
        <tbody>
          {weeks.map((week, w) => (
            <tr key={w}>{week.map((d, i) => d === day
              ? <td key={i} className="big"><svg viewBox="0 0 52 46" aria-hidden="true"><path pathLength={1} d="M30 4C12 2 3 14 5 25s16 18 28 15 17-14 13-24S32 3 20 7" /></svg>{d}</td>
              : <td key={i} className={d && events.has(d) ? "ev" : undefined}>{d ?? ""}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export type ChristianV4Props = {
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

export function ChristianV4({ say, title, blessing, coverDate, bride, groom, intro, startAt, timezone, venueName, hashtag, showIntro, countdown, welcome, schedule, scheduleTitle, explore, guestTitle, guestCards, closing, children }: ChristianV4Props) {
  const [titleA = "", titleB = ""] = title.split(/\s*&\s*/);
  const nameA = bride?.trim() || titleA, nameB = groom?.trim() || titleB;
  const firstA = firstWord(nameA), firstB = firstWord(nameB);
  const couple = [firstA, firstB].filter(Boolean).join(" & ");
  const monogram = [initial(nameA), initial(nameB)].filter(Boolean).join("&");
  const places = venueName?.trim() ? venueName.trim().split(/\s*,\s*/).filter(Boolean) : [];

  // The wedding day in the event's own timezone
  const local = startAt ? utcIsoToZonedInputValue(startAt, timezone || "Asia/Kolkata") : "";
  const [y, m, d] = local.slice(0, 10).split("-").map(Number) as [number?, number?, number?];
  const hasDate = Boolean(y && m && d);
  const weekday = hasDate ? WEEKDAYS[new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay()] : "";
  const longDate = hasDate ? `${d} ${MONTHS[m! - 1]} ${y}` : "";

  const entries = schedule.map((ceremony) => ({ ceremony, ...when(ceremony.time) }));
  const mainDate = hasDate ? local.slice(0, 10) : null;
  const sameDay = entries.filter((e) => e.date === mainDate);
  const main = sameDay.find((e) => /mass|church|vow|wedding|nuptial|ceremony|marriage/i.test(`${e.ceremony.key} ${e.ceremony.name}`)) ?? sameDay[0];
  const receptionLater = main ? entries.slice(entries.indexOf(main) + 1).some((e) => /reception|dinner|party/i.test(e.ceremony.name)) : false;
  const dates = [...new Set(entries.map((e) => e.date).filter((x): x is string => Boolean(x)))].sort();
  const monthDays = new Set(dates.filter((x) => hasDate && x.startsWith(local.slice(0, 7))).map((x) => Number(x.slice(8, 10))));
  const celebrationNote = dates.length > 1 && dates.length < COUNT_WORDS.length && dates.every((x) => x.slice(0, 7) === dates[0]!.slice(0, 7))
    ? (() => {
      const nums = dates.map((x) => Number(x.slice(8, 10)));
      const [yy, mm] = dates[0]!.split("-").map(Number) as [number, number];
      const list = nums.length > 1 ? `${nums.slice(0, -1).join(", ")} & ${nums[nums.length - 1]}` : String(nums[0]);
      return `${COUNT_WORDS[dates.length]} of celebration: ${list} ${MONTHS[mm - 1]} ${yy}.`;
    })() : null;

  // Day headings for the order of celebrations
  const groups: { day: string; items: typeof entries }[] = [];
  for (const entry of entries) {
    const last = groups[groups.length - 1];
    if (last && last.day === entry.day) last.items.push(entry);
    else groups.push({ day: entry.day, items: [entry] });
  }
  let side = 0;
  const tag = hashtag ? <RajasthaniTag hashtag={hashtag} hint={say("wCopy")} /> : null;
  const ringText = places.length ? `${Array(3).fill(places.join(" · ").toUpperCase()).join(" · ")} ·` : "";
  const rootClass = `${styles.root} ${christianFontVariables}`;

  return (
    <>
      <div className={rootClass} data-ce-root="">
        {showIntro && <ChristianIntro words={{ invited: say("wOpenLine"), request: say("wOpenRequest"), faith: say("wOpenFaith"), hint: say("wOpenHint"), skip: say("wSkip") }} couple={couple || title} names={[nameA, nameB].filter(Boolean).join(" & ") || title} monogram={monogram || "♥"}
          dateMark={hasDate ? `${d} · ${ROMAN_MONTHS[m! - 1]} · ${y}` : ""} />}

        <header className="hero" data-edit-section="hero">
          <svg className="shade" viewBox="0 0 210 120" data-euc="" aria-hidden="true" /><svg className="shade b" viewBox="0 0 210 120" data-euc="" aria-hidden="true" />
          <div className="inv-wrap reveal">
            <div className="env" aria-hidden="true" />
            {main && (
              <div className="det deckle-wrap" aria-hidden="true" data-ceremony={entries.indexOf(main)}><div className="paper" data-deckle="">
                <p className="cap" data-edit="@name" data-edit-at="left">{main.ceremony.name}</p>{main.time && <b data-edit="@time" data-edit-at="left">{main.time}</b>}
                {main.ceremony.venue && <p data-edit="@venue" data-edit-at="left">{main.ceremony.venue}</p>}
                {receptionLater && <><div className="mini" /><p className="cap" data-edit="wReceptionNote" data-edit-at="left" style={{ letterSpacing: ".25em" }}>{say("wReceptionNote")}</p></>}
              </div></div>
            )}
            <svg className="ribbon-trail" viewBox="0 0 800 200" fill="none" aria-hidden="true"><defs><linearGradient id="ce-rt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#A8B89F" /><stop offset=".5" stopColor="#8A9C81" /><stop offset="1" stopColor="#6C7E64" /></linearGradient></defs>
              <path d="M0 150C120 60 220 190 360 120S600 30 800 90" stroke="url(#ce-rt)" strokeWidth="22" strokeLinecap="round" /><path d="M0 150C120 60 220 190 360 120S600 30 800 90" stroke="#FFFFFF" strokeWidth="3" strokeOpacity=".35" transform="translate(0,-5)" /></svg>
            <svg className="sprig tl" viewBox="0 0 210 120" data-euc="" aria-hidden="true" />
            <svg className="sprig br" viewBox="0 0 210 120" data-euc="" aria-hidden="true" />
            <div className="deckle-wrap"><div className="inv paper" data-deckle="">
              <p className="cap press" data-edit="blessing">{blessing || "With joyful hearts"}</p>
              {intro && <p className="lead" data-edit="heroIntro">{intro}</p>}
              <h1 className="names press" data-edit="@names">
                <span className="fn">{firstA}</span>{restWords(nameA) && <span className="sn">{restWords(nameA).toUpperCase()}</span>}
                {nameB && <><span className="amp">&amp;</span><span className="fn">{firstB}</span>{restWords(nameB) && <span className="sn">{restWords(nameB).toUpperCase()}</span>}</>}
              </h1>
              <div className="rule" />
              {coverDate ? <p className="when press" data-edit="startAt coverDate dateFormat"><em>{coverDate}</em></p> : hasDate && <p className="when press" data-edit="startAt coverDate dateFormat">{weekday}<em>{longDate}</em></p>}
              {places.length > 0 && <p className="where cap" data-edit="venueName">{places.join(" · ")}</p>}
              {tag}{tag && <br />}
              {explore && <a data-edit="exploreLabel" href={explore.href} className="btn">{explore.label}</a>}
            </div></div>
            {(places.length > 0 || hasDate) && (
              <div className="stamp" aria-hidden="true"><div className="art">
                <svg viewBox="0 0 70 60" fill="none" stroke="#3A5A8C" strokeWidth="1.2"><path d="M14 56V22h10v34M46 56V22h10v34M24 56V30l11-9 11 9v26M14 22q5-10 10 0M46 22q5-10 10 0M19 12v-6M16 9h6M51 12v-6M48 9h6M35 21v-8M32 16h6M31 56v-9a4 4 0 0 1 8 0v9M6 56h58" /><circle cx="35" cy="35" r="4" /><path d="M2 59q8-4 16 0t16 0 16 0 16 0" /></svg>
                <b data-edit="venueName">{[places[0]?.toUpperCase(), hasDate ? y : null].filter(Boolean).join(" · ")}</b></div></div>
            )}
            {hasDate && (
              <svg data-edit="startAt venueName" data-edit-at="corner" className="postmark" viewBox="0 0 120 120" aria-hidden="true">
                <defs><path id="ce-pm" d="M60,60 m-44,0 a44,44 0 1,1 88,0 a44,44 0 1,1 -88,0" /></defs>
                <g fill="none" stroke="#3A5A8C" strokeWidth="1.3"><circle cx="60" cy="60" r="54" /><circle cx="60" cy="60" r="34" /></g>
                {ringText && <text fill="#3A5A8C" style={{ fontFamily: "var(--jost)" }} fontSize="9" letterSpacing="3" textLength="270" lengthAdjust="spacingAndGlyphs"><textPath href="#ce-pm">{ringText}</textPath></text>}
                <text x="60" y="56" textAnchor="middle" fill="#3A5A8C" style={{ fontFamily: "var(--serif)" }} fontSize="15" fontStyle="italic">{d} {MONTHS[m! - 1]!.slice(0, 3)}</text>
                <text x="60" y="72" textAnchor="middle" fill="#3A5A8C" style={{ fontFamily: "var(--jost)" }} fontSize="10" letterSpacing="2">{y}</text>
              </svg>
            )}
            <i className="petal" style={{ left: "-12%", top: "62%", background: "#F3E2D8", transform: "rotate(30deg)" }} />
            <i className="petal" style={{ left: "-6%", top: "70%", background: "#FFFDF8", transform: "rotate(-40deg) scale(.8)" }} />
            <i className="petal" style={{ right: "-10%", top: "22%", background: "#EBD2C6", transform: "rotate(80deg) scale(.9)" }} />
            <i className="petal" style={{ right: "-16%", top: "84%", background: "#FFFDF8", transform: "rotate(10deg)" }} />
            <i className="petal" style={{ left: "8%", bottom: "-9%", background: "#F3E2D8", transform: "rotate(120deg) scale(.7)" }} />
            {monogram && <div className="wax" aria-hidden="true"><span data-edit="@names" data-edit-at="below">{monogram}</span></div>}
          </div>
        </header>

        {countdown && (
          <section className="std" id="countdown">
            <div className={`grid${hasDate ? "" : " solo"}`}>
              {hasDate && <Calendar words={say("wWeDo")} year={y!} month={m!} day={d!} events={monthDays} />}
              <div className="right reveal">
                <p className="cap" data-edit="wSaveDate">{say("wSaveDate")}</p>
                <h2 data-edit="countdownTitle">{countdown.title.replace(/\s*\S+$/, "")} <span className="script">{countdown.title.trim().split(/\s+/).pop()}</span></h2>
                <div className="cd" data-ce-countdown={countdown.date}>
                  {(["d", "h", "m", "s"] as const).map((unit) => (
                    <div key={unit}><strong data-unit={unit} data-edit={unit === "d" ? "startAt" : undefined} data-edit-at="left">{unit === "d" ? "0" : "00"}</strong><small data-edit={UNIT_KEYS[unit]} data-edit-at="below">{say(UNIT_KEYS[unit])}</small></div>
                  ))}
                </div>
                {say("wDaysLine", celebrationNote ?? "") && <p className="note" data-edit="wDaysLine">{say("wDaysLine", celebrationNote ?? "")}</p>}
              </div>
            </div>
          </section>
        )}

        {welcome && (
          <section className="welcome" id="welcome">
            <div className="head reveal"><p className="cap" data-edit="welcomeKicker">{welcome.kicker}</p><h2 data-edit="welcomeTitle">{welcome.title.replace(/\s*\S+$/, "")} <span className="script">{welcome.title.trim().split(/\s+/).pop()}</span></h2></div>
            {welcome.message && (
              <div className="deckle-wrap reveal" style={{ maxWidth: 760, margin: "auto" }}><div className="letter paper" data-deckle="">
                <div className="dear" data-edit="wDear">{say("wDear")}</div>
                <p className="body" data-edit="wishMessage">{welcome.message}</p>
                {couple && <div className="sign" data-edit="@names">{couple}</div>}
              </div></div>
            )}
            {(welcome.brideParents || welcome.groomParents) && (
              <div className={`fams${welcome.brideParents && welcome.groomParents ? "" : " one"}`}>
                {welcome.brideParents && <div className="reveal"><div className="initial" data-edit="@names">{initial(nameA) || "♥"}</div><p className="cap" data-edit="wBride">{say("wBride")}</p><h3 data-edit="@names">{nameA || "The Bride"}</h3><p data-edit="brideParents wDaughterOf">{say("wDaughterOf")} {welcome.brideParents}</p></div>}
                {welcome.groomParents && <div className="reveal"><div className="initial" data-edit="@names">{initial(nameB) || "♥"}</div><p className="cap" data-edit="wGroom">{say("wGroom")}</p><h3 data-edit="@names">{nameB || "The Groom"}</h3><p data-edit="groomParents wSonOf">{say("wSonOf")} {welcome.groomParents}</p></div>}
              </div>
            )}
          </section>
        )}

        {entries.length > 0 && (
          <section className="prog" id="ceremonies">
            <div className="head reveal"><p className="cap" data-edit="wOrder">{say("wOrder")}</p><h2 data-edit="scheduleTitle">{scheduleTitle.replace(/\s*\S+$/, "")} <span className="script">{scheduleTitle.trim().split(/\s+/).pop()}</span></h2></div>
            <div className="tl">
              {groups.map((group, g) => (
                <div key={g}>
                  {group.day && <div className="dayrow reveal" data-ceremony={schedule.indexOf(group.items[0]!.ceremony)}><span data-edit="@time">{group.day}</span></div>}
                  {group.items.map(({ ceremony, time }) => (
                    <div key={ceremony.key} data-ceremony={schedule.indexOf(ceremony)} className={`item${side++ % 2 ? " r" : ""} reveal`}><span className="node" />
                      <div className="time">{time && <b data-edit="@time">{time}</b>}</div>
                      <div className="entry"><svg className="ico" viewBox="0 0 64 64" aria-hidden="true">{ceremonyIcon(ceremony)}</svg>
                        <div><h3 data-edit="@name">{ceremony.name}</h3>{ceremony.venue && <p className="pl" data-edit="@venue">{ceremony.venue}</p>}
                          {ceremony.details && <p className="d" data-edit="@details">{ceremony.details}</p>}
                          {ceremony.dressCode && <p className="dress" data-edit="@dressCode wDress">{say("wDress")} {ceremony.dressCode}</p>}</div></div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </section>
        )}

        {guestCards.length > 0 && (
          <section className="notes" id="guest-details">
            <div className="head reveal"><p className="cap" data-edit="wGuests">{say("wGuests")}</p><h2 data-edit="guestDetailsTitle">{guestTitle.replace(/\s*\S+$/, "")} <span className="script">{guestTitle.trim().split(/\s+/).pop()}</span></h2></div>
            <div className="grid">
              {guestCards.map((card, i) => (
                <div key={card.key} className="note reveal">
                  <div className="num">{NUMERALS[i] ?? `${i + 1}.`}</div><h3 data-edit={GUEST_KEYS[card.key].title}>{card.title}</h3>
                  {card.lines.filter(Boolean).map((line, j) => <p key={j} data-edit={GUEST_KEYS[card.key].text} className={j ? "sm" : undefined}>{line}</p>)}
                  {card.key === "dress" && <div className="fabric" aria-hidden="true">{["#F3EDE2", "#EBD8CE", "#B3C2A8", "#AFC0DA", "#D8C49A"].map((c) => <span key={c} style={{ backgroundColor: c }} />)}</div>}
                  {card.link && <a data-edit="directionsLabel venueMap" target="_blank" rel="noreferrer" href={card.link.href}>{card.link.label.toUpperCase()}</a>}
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {children && <div style={{ background: "#ECE5DA" }}>{children}</div>}

      <div className={rootClass} data-ce-root="">
        <footer data-edit-section="closing">
          <p className="script big" data-edit="wAltar">{say("wAltar")}</p>
          <p className="it" data-edit="closing">{closing?.trim() || "With love and folded hands, we look forward to celebrating with you."}</p>
          <h3 data-edit="@names">{nameA}{nameB && <> <span className="script" style={{ color: "var(--champ-lt)" }}>&amp;</span> {nameB}</>}</h3>
          {tag && <p className="cap" data-edit="wTagLine" style={{ marginTop: 36, color: "rgba(252,250,245,.6)" }}>{say("wTagLine")}</p>}
          {tag}
          <svg className="bells" viewBox="0 0 80 50" fill="none" stroke="#E3CF9F" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true"><path d="M24 10c-8 0-12 8-12 18l-4 8h32l-4-8c0-10-4-18-12-18zM24 10V5M20 40a4 4 0 0 0 8 0" /><path d="M56 10c-8 0-12 8-12 18l-4 8h32l-4-8c0-10-4-18-12-18zM56 10V5M52 40a4 4 0 0 0 8 0" /><path d="M24 5q16-6 32 0M40 2v4" /></svg>
        </footer>
      </div>
      <ChristianEffects />
    </>
  );
}
