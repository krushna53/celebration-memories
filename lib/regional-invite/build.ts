import template from "./template";
import themes from "./themes.json";

/**
 * TypeScript port of everymoment-5-templates/reference/build_invite.py build(): fills the
 * {{TOKENS}} of the unchanged reference template (./template.ts) and returns the whole HTML
 * page, shown in a full-screen <iframe srcDoc>. Theme data comes from ./themes.json; art from
 * public/punjabi-wedding/regional/<theme>/. Differences from the Python: images are URLs
 * (nothing is resized or copied), and the seal SVG is a data URI instead of img/seal.svg.
 */

export interface InviteEvent {
  name: string;
  /** The name in the region's script (shown on the card art), e.g. "મહેંદી". */
  local?: string;
  /** YYYY-MM-DD */
  date: string;
  time?: string;
  place?: string;
  dress?: string;
  main?: boolean;
  reception?: boolean;
  title?: string;
  note?: string;
}

/** Same shape as everymoment-5-templates/reference/configs/*.json. */
export interface InviteConfig {
  groom: string;
  bride: string;
  groom_line?: string;
  bride_line?: string;
  bride_first?: boolean;
  families?: string;
  opening?: string;
  muhurat?: string;
  muhurat_label?: string;
  venue: { name: string; address?: string; city?: string; maps?: string };
  events: InviteEvent[];
  theme: string;
  music?: boolean;
  rsvp?: { whatsapp?: string; by?: string };
  /** Image URLs. */
  photos?: { couple?: string; venue?: string; seal?: string; story?: { src: string; caption?: string }[] };
  utc_offset?: string;
  invocation?: string;
  blessing?: string;
  greeting?: string;
  initials?: string;
  ribbon_hue?: number;
}

type Theme = { tokens: string; dark: boolean; hue: number; petal: string[]; heart: string[]; invocation: string; blessing: string; greeting: string };

/** THEMES, built from themes.json in the Python's token order. */
const THEMES: Record<string, Theme> = Object.fromEntries(themes.map((t) => {
  const c = t.colors;
  const rgb = (value: string) => value.replace(/^rgb\(|\)$/g, "");
  const tokens = `--paper:${c.paper};--blush:${c.blush};--pearl:${c.pearl};--ink:${c.ink};--mauve:${c.mauve};--rose:${c.rose};--rose-lt:${c["rose-lt"]};--wine:${c.wine};--gold:${c.gold};--gold-lt:${c["gold-lt"]};--glow:${rgb(c.glow)};--glow2:${rgb(c.glow2)}`;
  return [t.id, { tokens, dark: t.dark_envelope, hue: t.ribbon_hue, petal: t.particles.petals, heart: t.particles.hearts,
    invocation: t.invocation, blessing: t.blessing, greeting: t.rsvp_greeting }];
}));

const DARK_GATE = "#gate .top,#gate .hint,#gate .rhint{background:radial-gradient(60% 70% at 50% 50%,rgba(0,0,0,.5),rgba(0,0,0,0))}"
  + "#gate .top .t,#gate .hint b,#gate .rhint b{color:var(--gold-lt)}#gate .top .sub,#gate .hint span,#gate .rhint span{color:var(--pearl)}";

// event card colours by keyword: (tint, art gradient, chip)
const EVENT_LOOKS: [string[], [string, string, string]][] = [
  [["haldi", "pithi", "mayun", "gaye holud"], ["#ffd968", "linear-gradient(160deg,#ffd95e,#ee9b17)", "#f6c533"]],
  [["mehendi", "mehndi", "mehandi"], ["#b9dc8f", "linear-gradient(160deg,#9fd16a,#3f8a3a)", "linear-gradient(135deg,#5aa646 50%,#f2c14e 50%)"]],
  [["sangeet", "cocktail", "dandiya", "garba"], ["#dba6e8", "linear-gradient(160deg,#b862d6,#e85b9f)", "linear-gradient(135deg,#9b4fd0 50%,#ef7fb4 50%)"]],
  [["tilak", "roka", "sagai", "engagement", "ring", "mangni"], ["#f6b27a", "linear-gradient(160deg,#ffb35c,#d9541e)", "linear-gradient(135deg,#f08a2c 50%,#c9362b 50%)"]],
  [["reception", "walima", "valima", "bou bhaat", "party"], ["#c9a0b4", "linear-gradient(160deg,#a8466e,#4a1430)", "linear-gradient(135deg,#1e1a1c 50%,#b08a52 50%)"]],
  [["shaadi", "wedding", "vivah", "vivaah", "nikah", "biye", "anand karaj", "kalyanam", "pheras", "lagan"], ["#e59aa6", "linear-gradient(160deg,#c02444,#6a0e25)", "linear-gradient(135deg,#b8213f 50%,#d9ad52 50%)"]],
];
const DEFAULT_LOOK: [string, string, string] = ["#e6cc93", "linear-gradient(160deg,#d9b56e,#8a6a35)", "linear-gradient(135deg,#b08a52 50%,#fcf7f5 50%)"];
const MAIN_WORDS = EVENT_LOOKS[5]![0];
const RECEPTION_WORDS = EVENT_LOOKS[4]![0];

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** html.escape(s, quote=True) */
export function esc(value: unknown): string {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
}

/** json.dumps(value, ensure_ascii=False) with Python's ", " and ": " separators; "<" escaped so no value can close the script tag. */
function json(value: unknown): string {
  const dump = (v: unknown): string => Array.isArray(v) ? `[${v.map(dump).join(", ")}]`
    : v && typeof v === "object" ? `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${dump(x)}`).join(", ")}}`
      : JSON.stringify(v);
  return dump(value).replace(/</g, "\\u003c");
}

function look(ev: InviteEvent): [string, string, string] {
  const n = ev.name.toLowerCase();
  return EVENT_LOOKS.find(([keys]) => keys.some((k) => n.includes(k)))?.[1] ?? DEFAULT_LOOK;
}

/** shrink long words so they stay inside the card art */
function glyphSize(e: InviteEvent): string {
  const n = [...(e.local || e.name)].length;
  return n > 9 ? ` style="font-size:${Math.max(20, Math.floor((44 * 9) / n))}px;text-align:center;padding:0 12px"` : "";
}

/** A calendar date (YYYY-MM-DD), with the strftime pieces the template uses. */
function day(d: string) {
  const [y, m, dd] = d.split("-").map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, dd));
  const A = DAYS[date.getUTCDay()]!; const B = MONTHS[date.getUTCMonth()]!;
  return { year: y, month: m, day: dd, A, a: A.slice(0, 3), B, b: B.slice(0, 3) };
}

function time24(t: string | undefined, fallback: [number, number] = [19, 0]): [number, number] {
  const m = /(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m/i.exec(String(t ?? ""));
  if (!m) return fallback;
  return [(Number(m[1]) % 12) + (m[3]!.toLowerCase() === "p" ? 12 : 0), Number(m[2] ?? 0)];
}

const pad = (n: number) => String(n).padStart(2, "0");
const utcStamp = (ms: number) => { const d = new Date(ms); return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`; };
/** urllib.parse.urlencode / quote: spaces as + in the query, %20 in a path */
const quote = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);

export function sealSvg(initials: string, theme: Theme): string {
  const tok = Object.fromEntries(theme.tokens.split(";").map((kv) => kv.split(":") as [string, string]));
  const [rose, wine, gold] = [tok["--rose"], tok["--wine"], tok["--gold-lt"]];
  const pts: string[] = [];
  for (let i = 0; i < 36; i++) { // wobbly wax edge
    const a = (i / 36) * 2 * Math.PI; const r = 92 + 5 * Math.sin(i * 2.3) + 3 * Math.cos(i * 5.1);
    pts.push(`${(100 + r * Math.cos(a)).toFixed(1)},${(100 + r * Math.sin(a)).toFixed(1)}`);
  }
  const fs = [...initials].length <= 2 ? 64 : 46;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><defs><radialGradient id="w" cx="38%" cy="32%" r="75%"><stop offset="0" stop-color="${rose}"/><stop offset="1" stop-color="${wine}"/></radialGradient>
<filter id="e"><feGaussianBlur in="SourceAlpha" stdDeviation="1.2"/><feOffset dx="1.5" dy="2"/><feComposite in2="SourceAlpha" operator="arithmetic" k2="-1" k3="1"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .55 0"/><feComposite in2="SourceGraphic" operator="over"/></filter></defs>
<polygon points="${pts.join(" ")}" fill="url(#w)"/><circle cx="100" cy="100" r="70" fill="none" stroke="${wine}" stroke-width="5" opacity=".55" filter="url(#e)"/>
<circle cx="100" cy="100" r="62" fill="none" stroke="${gold}" stroke-width="1.2" stroke-dasharray="2 5" opacity=".7"/>
<text x="100" y="${(100 + fs * 0.34).toFixed(0)}" text-anchor="middle" font-family="Didot,'Bodoni 72',Georgia,serif" font-size="${fs}" letter-spacing="2" fill="${wine}" filter="url(#e)">${esc(initials)}</text>
<ellipse cx="72" cy="58" rx="26" ry="12" fill="#fff" opacity=".18" transform="rotate(-30 72 58)"/></svg>`;
}

const ART = "/punjabi-wedding/regional";
/** Designs with their own sample venue and attire photos; the others share one set. The sample couple is always the design's own. */
const OWN_PHOTOS = new Set(["kerala-kasavu", "emerald-nikah", "kashmiri-chinar", "odia-konark", "seaside-sunset"]);
/** Their frame photo shows real paper: until the couple adds a photo, the words stand right on it. */
const BARE_PAPER = "#arch .photo{border-color:transparent}#arch .photo::before,#arch .photo::after{display:none}"
  + "#arch .txt{left:19%;right:19%;top:25%;bottom:13%}#arch .nm{font-size:clamp(46px,14vw,68px)}#arch .par{font-size:clamp(12px,3.2vw,15px)}#arch .req{font-size:clamp(14px,3.8vw,18px)}";
/** The names cross the photographed ribbons, so they carry their own shade. */
const RIBBON_SHADE = "#gate .top .om,#gate .top .t,#gate .top .sub,#gate .hint b,#gate .hint span{text-shadow:0 1px 2px rgba(0,0,0,.9),0 0 10px rgba(0,0,0,.75),0 0 22px rgba(0,0,0,.6)}";

/** build(cfg): the finished invite page as one HTML string. */
export function build(cfg: InviteConfig): string {
  const tname = THEMES[cfg.theme] ? cfg.theme : "vedic-minimal";
  const theme = THEMES[tname]!;
  const events = cfg.events;
  if (!events.length) throw new Error("build(): the invite needs at least one event");
  const main = events.find((e) => e.main) ?? events.find((e) => MAIN_WORDS.some((w) => e.name.toLowerCase().includes(w))) ?? events[0]!;
  const rec = events.find((e) => e.reception) ?? events.find((e) => RECEPTION_WORDS.some((w) => e.name.toLowerCase().includes(w)));
  const tz = cfg.utc_offset ?? "+05:30";
  const sign = tz[0] === "-" ? -1 : 1; const [th, tm] = tz.slice(1).split(":").map(Number) as [number, number];
  const offMs = sign * (th * 60 + tm) * 60000;
  const d = day(main.date); const [hh, mm] = time24(cfg.muhurat || main.time);
  const startUtc = Date.UTC(d.year, d.month - 1, d.day, hh, mm) - offMs;
  const [g, b] = [cfg.groom, cfg.bride];
  const [first, second] = cfg.bride_first ? [b, g] : [g, b];
  const [l1, l2] = cfg.bride_first ? [cfg.bride_line ?? "", cfg.groom_line ?? ""] : [cfg.groom_line ?? "", cfg.bride_line ?? ""];
  const couple = `${first} & ${second}`;
  const venue = cfg.venue;
  const vfull = [venue.name, venue.address].filter(Boolean).join(", ");
  const maps = venue.maps || `https://www.google.com/maps/search/?api=1&query=${quote(vfull)}`;
  const label = cfg.muhurat_label ?? "Pheras";
  const when = `${label} at ${cfg.muhurat || main.time || ""} · ${venue.name}`.replace(" at  ·", " ·");
  const cal = `https://calendar.google.com/calendar/render?${new URLSearchParams({
    action: "TEMPLATE", text: `${couple}'s ${main.name}`,
    dates: `${utcStamp(startUtc)}/${utcStamp(startUtc + 4 * 3600000)}`,
    details: when, location: vfull,
  })}`;

  const cards = events.map((e) => {
    const [tint, c1, c2] = look(e); const ed = day(e.date);
    const chip = e.dress ? `<div class="chip"><i></i><div><span>Dress code</span><b>${esc(e.dress)}</b></div></div>` : "";
    return `\n      <article class="card" data-tint="${tint}" style="--c1:${c1};--c2:${c2}"><div class="art"><svg class="mand"><use href="#mandala"/></svg><span class="glyph"${glyphSize(e)}>${esc(e.local || e.name)}</span></div>`
      + `<div class="body"><div class="meta">${ed.a} · ${ed.day} ${ed.b}${e.time ? ` · ${esc(e.time)}` : ""}</div><h3>${esc(e.name)}</h3><div class="place">${esc(e.place || venue.name)}</div>${chip}</div></article>`;
  });

  const photos = cfg.photos ?? {};
  const cssUrl = (src: string) => `url(&quot;${esc(encodeURI(decodeURISafe(src)))}&quot;)`;
  let storyHtml = (photos.story ?? []).slice(0, 6).map((ph) =>
    `\n      <figure class="card" style="margin:0"><div class="ph" style="background-image:${cssUrl(ph.src)}"></div><p>${esc(ph.caption ?? "")}</p></figure>`);
  if (!storyHtml.length) { // placeholders so the section never looks empty
    storyHtml = ([["couple.jpg", "Just us two"], ["venue.jpg", "Where it all happens"], ["attire.jpg", "Dressed for forever"]] as const).map(([f, cap]) =>
      `\n      <figure class="card" style="margin:0"><div class="ph contain" style="background-image:url(img/${f});background-color:var(--pearl)${OWN_PHOTOS.has(tname) ? ";background-size:cover" : ""}"></div><p>${cap}</p></figure>`);
  }

  let reception = "";
  if (rec) {
    const rd = day(rec.date);
    reception = `  <section id="reception">
    <div class="stage" id="stage">
      <canvas class="lights" id="lights" aria-hidden="true"></canvas>
      <div class="valance"></div>
      <div class="rcard">
        <div class="eyebrow">You're invited to the</div>
        <h2 class="foil">${esc(rec.title || `Grand ${rec.name}`)}</h2>
        <div class="d">${rd.A}, ${rd.day} ${rd.B} ${rd.year}</div>
        <p>${esc(rec.time ?? "")}${rec.time ? " onwards" : ""}${rec.note ? ` · ${esc(rec.note)}` : ""}</p>
        <p>${esc(rec.place || venue.name)}</p>
        ${rec.dress ? `<div class="dc">Dress code: ${esc(rec.dress)}</div>` : ""}
      </div>
      <div class="cur l"></div><div class="cur r"></div>
    </div>
  </section>`;
  }

  const blessing = cfg.blessing || theme.blessing;
  const mq = [blessing, couple, blessing, `${d.day} ${d.B} ${d.year}`, blessing, venue.city || venue.name]
    .map((x) => `<span>${esc(x)}</span><em>✦</em>`).join("");
  const initials = cfg.initials || ([...first][0]! + [...second][0]!).toUpperCase();
  const seal = photos.seal || `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sealSvg(initials, theme))}`;

  // images: theme art, venue, couple photo (the Python's img/ folder)
  const samples = `${ART}/${OWN_PHOTOS.has(tname) ? tname : "shared"}`;
  const images: Record<string, string> = {
    "frame.jpg": `${ART}/${tname}/frame.webp`, "envelope.jpg": `${ART}/${tname}/envelope.webp`, "curtain.jpg": `${ART}/${tname}/curtain.webp`,
    "couple.jpg": photos.couple || `${ART}/${tname}/couple.webp`, "venue.jpg": photos.venue || `${samples}/venue.webp`, "attire.jpg": `${samples}/attire.webp`,
  };

  const particles = { petal: theme.petal, gold: ["#f7e3a6", "#e6cc93", "#d9ad52", "#fff4d0"], heart: theme.heart };
  const runtime = { opening: cfg.opening ?? "ribbon", ribbonHue: cfg.ribbon_hue ?? theme.hue,
    greeting: cfg.greeting || theme.greeting, couple,
    whatsapp: String(cfg.rsvp?.whatsapp ?? "").replace(/\D/g, ""), music: cfg.music ?? true };
  const inv = cfg.invocation ?? theme.invocation;
  const T: Record<string, string> = {
    TITLE: esc(`${first} weds ${second}`), INVOCATION: esc(inv), COUPLE: esc(couple), DATE_DOTS: `${pad(d.day)} · ${pad(d.month)} · ${d.year}`,
    SEAL: esc(seal), NAME1: esc(first), NAME2: esc(second), LINE1: esc(l1), LINE2: esc(l2),
    DOW: d.A, DAY: String(d.day), MONTH: d.B, YEAR: String(d.year), WHEN: esc(when), MAIN_LC: esc(label.toLowerCase()),
    CAL_URL: esc(cal), MARQUEE: mq + mq, EVENTS: cards.join(""), STORY: storyHtml.join(""), RECEPTION: reception,
    VENUE: esc(venue.name), ADDRESS: esc(venue.address ?? ""), MAPS_URL: esc(maps), VENUE_FULL_JS: json(vfull),
    RSVP_BY: esc(cfg.rsvp?.by ?? ""), FAMILIES: esc(cfg.families || `the families of ${first} & ${second}`),
    PARTICLES: json(particles), TARGET_MS: String(startUtc),
    THEME_CSS: `:root{${theme.tokens}}${theme.dark ? DARK_GATE : ""}${OWN_PHOTOS.has(tname) && !photos.couple ? BARE_PAPER : ""}${OWN_PHOTOS.has(tname) && theme.dark ? RIBBON_SHADE : ""}`, CFG_JSON: json(runtime),
  };
  let s = template.replace(/\{\{([A-Z_0-9]+)\}\}/g, (_, key: string) => {
    if (!(key in T)) throw new Error(`build(): no value for {{${key}}}`);
    return T[key]!;
  });
  if (!inv) s = s.replace('<div class="om"></div>', "").replace('<div class="om q"></div>', "");
  if (!cfg.rsvp?.by) s = s.replace(/<p class="center"[^>]*>Please reply by <\/p>/, "");
  // img/<file> → its URL (the Python copies them into OUT_DIR/img instead)
  s = s.replace(/(url\(|src=")img\/([\w.-]+)/g, (match, lead: string, file: string) => images[file] ? `${lead}${safeUrl(images[file])}` : match);
  const left = s.match(/\{\{[A-Z_]+\}\}/g);
  if (left) throw new Error(`build(): tokens left ${left.join(", ")}`);
  return s;
}

/** A URL that is safe unquoted inside url(…) and inside an attribute. */
function safeUrl(src: string): string {
  return encodeURI(decodeURISafe(src)).replace(/[()'"]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
}

function decodeURISafe(src: string): string {
  try { return decodeURI(src); } catch { return src; }
}
