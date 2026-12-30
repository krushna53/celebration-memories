import { esc } from "./build";
import { receptionIndex } from "@/lib/wedding-content";
import type { SayWords } from "@/lib/wedding-parts";

/**
 * The couple's own words and pictures on a regional invite. Its template (template.ts) is a copy that stays as it is,
 * so they are put into the finished page instead: each word goes where the design's own stands.
 */
const PLACES: [key: string, before: string, text: string, after: string][] = [
  ["wOpenLine", '<div class="hint"><b>', "You're invited", "</b>"], ["wOpenHint", "<span>", "Tap the seal to open", "</span>"],
  ["wTogether", '<div class="small q">', "Together with their families", "</div>"],
  ["wRequest", '<div class="req q">', "request the pleasure of your company at their wedding", "</div>"],
  ["wScroll", '<div class="scrollcue">', "Scroll", "<i>"],
  ["wSaveDate", '<div class="eyebrow" data-r>', "Save the date", "</div>"], ["wPull", "<h2 data-split>", "Pull to Reveal", "</h2>"],
  ["wDrag", 'id="pullhint">', "Drag the tassel down", "</p>"], ["wCalendar", ">", "Add to calendar", "</a>"],
  ["wDays", "<small>", "Days", "</small>"], ["wHours", "<small>", "Hours", "</small>"], ["wMinutes", "<small>", "Mins", "</small>"], ["wSeconds", "<small>", "Secs", "</small>"],
  ["wCelebrations", '<div class="eyebrow" data-r>', "The celebrations", "</div>"], ["wFestivities", "<h2 data-split>", "Wedding Festivities", "</h2>"],
  ["wDress", "<span>", "Dress code", "</span>"], ["wDress", '<div class="dc">', "Dress code", ": "],
  ["wSwipe", "<b>‹</b> ", "Swipe to see every function", " <b>›</b>"], ["wSwipeStory", "<b>‹</b> ", "Swipe to see more", " <b>›</b>"],
  ["wMoments", '<div class="eyebrow" data-r>', "Moments", "</div>"], ["wStory", "<h2 data-split>", "Our Story", "</h2>"],
  ["wInvitedTo", '<div class="eyebrow">', "You're invited to the", "</div>"],
  ["wLocation", '<div class="eyebrow" data-r>', "Location", "</div>"], ["wReach", "<h2 data-split>", "How to Reach", "</h2>"],
  ["wDirections", ">", "Get directions", "</a>"], ["wCopyAddress", ">", "Copy address", "</button>"],
  ["wWithLove", '<div class="eyebrow" data-r>', "With love", "</div>"],
];

export function withOwnWords(html: string, say: SayWords): string {
  for (const [key, before, text, after] of PLACES) {
    const own = say(key, text);
    if (own !== text) html = html.replaceAll(before + text + after, () => before + esc(own) + (own || after !== ": " ? after : ""));
  }
  const put = (key: string, place: RegExp) => { const own = say(key, ""); if (own) html = html.replace(place, (_, before: string, after: string) => before + esc(own) + after); };
  put("wCounting", /(<p class="center"[^>]*>)Counting down to the [^<]*(<\/p>)/);
  if (say("wOnwards") !== "onwards") html = html.replace(/(<div class="d">[^<]*<\/div>\s*<p>[^<]*) onwards/, (_, before: string) => `${before} ${esc(say("wOnwards"))}`);
  put("wReception", /(<h2 class="foil">)[^<]*(<\/h2>)/);
  return html;
}

/** The couple's own pictures: the design's art, a photo on a ceremony's card, and up to six story photos with their captions. */
export function withOwnPictures(html: string, theme: string, art: { frame?: string; envelope?: string; curtain?: string }, schedule: readonly { photoUrl?: string }[], story: (string | undefined)[], say: SayWords, demo: boolean): string {
  for (const [name, src] of Object.entries(art)) if (src) html = html.replaceAll(`/punjabi-wedding/regional/${theme}/${name}.webp`, () => src.replace(/[()'"\\\s]/g, encodeURIComponent));
  let card = 0;
  if (schedule.some(({ photoUrl }) => photoUrl)) html = html.replace(/(<article class="card"[^>]*>)<div class="art">[\s\S]*?<\/span><\/div>/g, (drawn, start: string) => {
    const src = schedule[card++]?.photoUrl;
    return src ? `${start}<div class="art" style="background:url(&quot;${esc(src)}&quot;) center/cover"></div>` : drawn;
  });
  const captions = story.map((_, i) => say(`wCaption${i + 1}`, ""));
  if (!story.some(Boolean) && !captions.some(Boolean)) return html;
  const start = html.indexOf('id="storyRail">') + 'id="storyRail">'.length, end = html.indexOf('<div class="dots" id="storyDots">');
  const figures = html.slice(start, end).match(/<figure[\s\S]*?<\/figure>/g) ?? [];
  // the sample couple's pictures only stand in on the sample invitation
  const samples = figures[0]?.includes("ph contain") ?? false;
  const shown = story.flatMap((src, i) => {
    const design = samples && !demo ? undefined : figures[i], caption = captions[i];
    if (src) return [`<figure class="card" style="margin:0" data-photo="${i + 1}"><div class="ph" style="background-image:url(&quot;${esc(src)}&quot;)"></div><p>${esc(caption)}</p></figure>`];
    return design ? [design.replace("<figure ", `<figure data-photo="${i + 1}" `).replace(/<p>[\s\S]*?<\/p>/, (text) => caption ? `<p>${esc(caption)}</p>` : text)] : [];
  });
  return `${html.slice(0, start)}\n      ${shown.join("\n      ")}\n    </div>\n    ${html.slice(end)}`;
}

// what each text and picture is called in the editor (features/wedding-preview/edit-spots.ts): [selector, keys, place, only while inside]
const MARKS: [string, string, string?, string?][] = [
  ["#gate .door.l", "envelopeArt", "corner"], ["#gate .om", "blessing"], ["#gate .t", "@names"], ["#gate .sub", "startAt"], ["#seal", "wSeal", "below"], ["#gate .hint b", "wOpenLine"], ["#gate .hint span", "wOpenHint"],
  ["#arch", "frameArt", "corner"], ["#arch .photo", "@artwork", "corner"], ["#arch .om", "blessing"], ["#arch .small", "wTogether"], ["#arch .nm", "@names"], ["#arch .req", "wRequest"], [".scrollcue", "wScroll"],
  ["#date .eyebrow", "wSaveDate"], ["#date h2", "wPull"], ["#paper .dow", "startAt"], ["#paper .day", "startAt"], ["#paper .mon", "startAt"], ["#paper .yr", "startAt"], ["#paper .when", "wMuhurat startAt venueName"], ["#pullhint", "wDrag"], ["#date .after p", "wCounting"],
  ["#count .u:nth-child(1) b", "startAt", "left"], ["#count .u:nth-child(1) small", "wDays", "below"], ["#count .u:nth-child(2) small", "wHours", "below"], ["#count .u:nth-child(3) small", "wMinutes", "below"], ["#count .u:nth-child(4) small", "wSeconds", "below"],
  ["#date .after .btn", "wCalendar"], [".marq", "wBlessing @names startAt venueName", "corner"],
  ["#fest .eyebrow", "wCelebrations"], ["#fest h2", "wFestivities"], ["#fest .swipe", "wSwipe"],
  ["#festRail .art", "@photo", "corner", "#festRail"], ["#festRail .meta", "@time", "", "#festRail"], ["#festRail h3", "@name", "", "#festRail"], ["#festRail .place", "@venue", "", "#festRail"], ["#festRail .chip b", "@dressCode wDress", "", "#festRail"],
  ["#story .eyebrow", "wMoments"], ["#story h2", "wStory"], ["#story .swipe", "wSwipeStory"],
  ["#reception .cur.l", "curtainArt", "corner"], ["#reception .eyebrow", "wInvitedTo"], ["#reception h2", "wReception"], ["#reception .d", "@time"], ["#reception .d + p", "@time wOnwards"], ["#reception .d + p + p", "@venue"], ["#reception .dc", "@dressCode wDress"],
  ["#reach .eyebrow", "wLocation"], ["#reach h2", "wReach"], ["#map", "venuePhoto venueMap venueAddress", "corner"], ["#reach h3", "venueName"], ["#address", "venueAddress"], ["#reach .btn.solid", "wDirections venueMap"], ["#copyAddr", "wCopyAddress"],
  ["#hashtag .eyebrow", "wTagLine"], ["#hashtag .btn", "hashtag wCopy"], ["#close .eyebrow", "wWithLove"], ["#close .script", "wFamilies"], ["#close img.seal", "wSeal", "corner"],
];

/** For the editor's preview: the names of everything, and (open) the page already open, unrolled and still. */
export function withEditMarks(html: string, schedule: readonly { name: string }[], open: boolean): string {
  const script = `(() => { const all = (s) => [...document.querySelectorAll(s)], mark = (el, keys, at, within) => { el.dataset.edit = keys; if (at) el.dataset.editAt = at; if (within) el.dataset.editWithin = within; };
    for (const [s, ...rest] of ${JSON.stringify(MARKS)}) all(s).forEach((el) => mark(el, ...rest));
    all('#arch .par').forEach((el, i) => mark(el, i ? 'brideParents wDaughterOf' : 'groomParents wSonOf'));
    all('#festRail > *').forEach((el, i) => { if (i < ${schedule.length}) el.dataset.ceremony = i; else el.querySelectorAll('[data-edit]').forEach((one) => mark(one, 'startAt')); });
    all('#reception .rcard').forEach((el) => { el.dataset.ceremony = ${receptionIndex(schedule)}; });
    all('[data-fx]').forEach((el) => el.removeAttribute('data-fx'));
    all('#storyRail > *').forEach((el, i) => { const n = el.dataset.photo || i + 1; el.querySelectorAll('.ph').forEach((one) => mark(one, 'storyPhoto' + n + ' wCaption' + n, 'corner', '#storyRail')); el.querySelectorAll('p').forEach((one) => mark(one, 'wCaption' + n, '', '#storyRail')); });
    ${open ? `document.querySelector('#gate').remove(); document.body.classList.remove('locked');
    all('[data-r],[data-split],[data-draw],#arch .q,#arch .ch').forEach((el) => el.classList.add('in'));
    document.querySelector('#tassel').click();` : ""} })();`;
  const still = open ? "<style>#petals{display:none}#pullhint{opacity:1!important}.cur{--open:.8}[data-r],.ch,.q,#paper,#tassel{transition:none!important}</style>" : "";
  return `${html}\n${still}<script>${script.replace(/<\//g, "<\\/")}</script>\n`;
}
