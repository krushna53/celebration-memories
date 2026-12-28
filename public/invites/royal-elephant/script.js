/*
 * Kaushik & Ankita — Royal Elephant wedding invitation. What the page cannot do in HTML/CSS alone:
 *   - pieces fading / rising in once as they scroll into view (data-reveal → data-in), e.g. the ceremony cards
 *   - each family scroll unrolling once, when it is reached (one at a time)
 *   - the photo wall: a rail that moves one frame at a time (auto, swipe or arrows) to its end, frames swinging
 *   - the live countdown, the guest counter's − / + buttons and the RSVP thank-you
 *   - being shown inside the app: the editor's live preview and the gallery card (see "embedded" below)
 * Tap-to-open, Reveal the Date and Yes / Maybe / No are HTML and CSS (see style.css).
 */
(() => {
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pad = (n) => String(n).padStart(2, "0");
  const page = $(".re-page");
  const opener = $("#open-invite");
  if (!page || page.dataset.started) return;
  page.dataset.started = "1";

  // A refresh should restart this invitation from its cover instead of restoring the old scroll offset.
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  const navigation = performance.getEntriesByType("navigation")[0];
  if (navigation?.type === "reload") {
    window.addEventListener(
      "pageshow",
      () => window.requestAnimationFrame(() => window.scrollTo({ top: 0, left: 0, behavior: "instant" })),
      { once: true },
    );
  }

  /* ---------- scroll-in reveals: once the invitation is open, pieces appear as they are reached ---------- */
  let revealIO = null;
  function watchReveals() {
    const items = $$("[data-reveal]:not([data-in])", page);
    if (reduced || !("IntersectionObserver" in window)) return items.forEach((el) => el.setAttribute("data-in", ""));
    revealIO ??= new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (!e.isIntersecting) return;
          revealIO.unobserve(e.target);
          e.target.setAttribute("data-in", "");
        }),
      { rootMargin: "0px 0px -8% 0px" },
    );
    items.forEach((el) => revealIO.observe(el));
  }
  // the page starts once the opening has gone (3.3s after the tap)
  const onOpened = () => setTimeout(() => {
    watchReveals();
    window.parent?.postMessage({ source: "royal-elephant", type: "opened" }, location.origin);
  }, opener.matches(":checked") && !document.documentElement.classList.contains("re-skip-opening") ? 3300 : 0);
  opener.addEventListener("change", () => opener.checked && onOpened());

  /* ---------- countdown ---------- */
  const count = $("[data-countdown]");
  const tick = () => {
    const left = Math.max(0, new Date(count.dataset.countdown).getTime() - Date.now());
    const parts = { days: Math.floor(left / 864e5), hours: Math.floor(left / 36e5) % 24, minutes: Math.floor(left / 6e4) % 60, seconds: Math.floor(left / 1e3) % 60 };
    $$("[data-unit]", count).forEach((b) => (b.textContent = pad(parts[b.dataset.unit])));
  };
  if (count) {
    tick();
    setInterval(tick, 1000);
  }

  /* ---------- family scrolls: measure the paper, unroll once the top rod is well into view ---------- */
  $$(".re-scrollWrap").forEach((wrap) => {
    const scroll = $(".re-scroll", wrap);
    const paper = $(".re-sheetIn", wrap);
    const measure = () => scroll.style.setProperty("--h", `${paper.offsetHeight}px`);
    measure();
    if ("ResizeObserver" in window) new ResizeObserver(measure).observe(paper);
    if (!("IntersectionObserver" in window)) return wrap.classList.add("re-open");
    // the zone reaches far up, so a scroll the guest jumped past is open when they look back
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          wrap.classList.add("re-open");
          io.disconnect();
        }
      },
      { rootMargin: "100000px 0px -20% 0px" },
    );
    io.observe(scroll);
  });

  /* ---------- photo wall: a rail with an end, one frame per step ----------
     It moves along one frame at a time (by itself, by swipe or with the arrows) until the last frame is in view and
     the rail's end shows; there it stops. Next from the end goes back to the start; Prev at the start does nothing. */
  const wall = $(".re-photoWall");
  let rebuildWall = () => {};
  if (wall) {
    const strip = $(".re-strip", wall);
    const track = $(".re-track", wall);
    const [prev, next] = $$(".re-arrow", wall);
    let frames = [];
    let index = 0;
    let busy = false;
    let timer = 0;
    const offset = (i) => frames[i].offsetLeft - frames[0].offsetLeft;
    // how far the rail can move: until its right end reaches the right edge of the wall
    const maxShift = () => Math.max(0, track.scrollWidth - strip.clientWidth);
    // the frame at which the rail has reached its end
    const lastStop = () => {
      const i = frames.findIndex((_, k) => offset(k) >= maxShift() - 2);
      return i === -1 ? frames.length - 1 : i;
    };
    const place = (animate) => {
      track.style.transition = animate && !reduced ? "" : "none";
      track.style.transform = `translateX(${-Math.min(offset(index), maxShift())}px)`;
      if (!animate || reduced) void track.offsetWidth; // apply at once, then let later moves animate again
      track.style.transition = "";
      if (prev) prev.disabled = index === 0;
      wall.classList.toggle("re-atEnd", index >= lastStop());
    };
    rebuildWall = () => {
      frames = $$("figure", track);
      index = Math.min(index, lastStop());
      place(false);
    };
    rebuildWall();
    const moveTo = (i) => {
      if (busy || i === index) return;
      index = i;
      busy = true;
      track.classList.add("re-moving");
      place(true);
      setTimeout(() => {
        track.classList.remove("re-moving");
        busy = false;
      }, reduced ? 0 : 900);
    };
    const stop = () => clearInterval(timer);
    const forward = () => moveTo(index >= lastStop() ? 0 : index + 1);
    const back = () => moveTo(Math.max(0, index - 1));
    prev?.addEventListener("click", () => (stop(), back()));
    next?.addEventListener("click", () => (stop(), forward()));
    // swipe: a drag of more than 40px moves one frame that way
    let downX = null;
    strip.addEventListener("pointerdown", (e) => {
      downX = e.clientX;
      stop();
    });
    strip.addEventListener("pointerup", (e) => {
      if (downX === null) return;
      const dx = e.clientX - downX;
      downX = null;
      if (Math.abs(dx) > 40) (dx < 0 ? forward : back)();
    });
    strip.addEventListener("pointercancel", () => (downX = null));
    window.addEventListener("resize", () => {
      index = Math.min(index, lastStop());
      place(false);
    });
    // by itself: one frame every few seconds, stopping at the end; it starts at the first frame
    const editing = () => document.documentElement.classList.contains("re-editing"); // the photos keep still while their pencils are out
    const begin = () => {
      index = 0;
      place(false);
      wall.classList.add("re-wallIn");
      if (reduced) return;
      // the first view stays a moment (photo, note, photo… from the first frame), then it moves along
      timer = setInterval(() => (index >= lastStop() || editing() ? stop() : moveTo(index + 1)), 2200);
    };
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver(
        ([e]) => {
          if (e.isIntersecting) {
            io.disconnect();
            begin();
          }
        },
        { threshold: 0.15, rootMargin: "0px 0px 12% 0px" },
      );
      io.observe(wall);
    } else begin();
  }

  /* ---------- RSVP: the guest counter, then the thank-you ---------- */
  const form = $("form.re-rsvpCard");
  if (form) {
    const [minus, plus] = $$(".re-stepper button", form);
    const guests = $(".re-stepper input", form);
    const setGuests = (n) => {
      const v = Math.min(10, Math.max(1, n));
      guests.value = v;
      minus.disabled = v <= 1;
      plus.disabled = v >= 10;
    };
    minus.addEventListener("click", () => setGuests(Number(guests.value) - 1));
    plus.addEventListener("click", () => setGuests(Number(guests.value) + 1));
    setGuests(1);
    // a sample has nowhere to send the reply: show the thank-you
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const thanks = document.createElement("div");
      thanks.className = "re-rsvpCard re-rsvpThanks";
      thanks.setAttribute("role", "status");
      thanks.innerHTML = `<span class="re-rsvpTick">✓</span><p></p>`;
      $("p", thanks).textContent = form.dataset.thanks;
      form.replaceWith(thanks);
    });
  }

  /* =================================================================================================================
   * Embedded in the app (same site only):
   *   ?embed            no "All designs" / "Create your own" buttons (the app has its own)
   *   ?embed&preview    the editor's live preview: starts on the page, not the folded card; the editor posts the
   *                     couple's details ({ type: "content", data }) and the page fills them in
   *   ?embed&thumb      the gallery card: the folded card, opened / closed by { type: "open" | "close" }
   * ================================================================================================================= */
  const params = new URLSearchParams(location.search);
  // a couple's own website: RoyalElephantInvitation.jsx sends their details; only then can the card be opened
  page.addEventListener("re-content", (e) => {
    applyContent(e.detail, true);
    opener.disabled = false;
  });
  if (params.has("embed")) {
    document.documentElement.classList.add("re-embedded");
    if (params.has("preview")) {
      document.documentElement.classList.add("re-skip-opening");
      opener.checked = true;
      onOpened();
    }
    window.addEventListener("message", (e) => {
      if (e.origin !== location.origin || e.data?.source !== "royal-elephant-app") return;
      if (e.data.type === "open") {
        opener.checked = true;
        opener.dispatchEvent(new Event("change", { bubbles: true }));
      }
      if (e.data.type === "close") opener.checked = false;
      if (e.data.type === "content") applyContent(e.data.data);
    });
    window.parent?.postMessage({ source: "royal-elephant", type: "ready" }, location.origin);
  }

  /* ---------- filling in the couple's details (from the editor) ---------- */
  const text = (el, value) => el && value !== undefined && (el.textContent = value);
  const esc = (s = "") => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
  const ARTS = [
    ["ring", /ring|engage|roka|sagai/i], ["mehendi", /mehendi|mehndi|henna/i], ["haldi", /haldi|halad|manjha|holud|pithi/i],
    ["sangeet", /sangeet|garba|dandiya|music|dance/i], ["vivaah", /vivaah|vivah|wedding|phera|nikah|anand|muhurt|biye|hast|baraat|varmala/i],
    ["reception", /reception|walima|dinner|cocktail|party/i],
  ];
  const kindOf = (title) => ARTS.find(([, re]) => re.test(title))?.[0] ?? "vivaah";
  // the ceremony cards and RSVP rows as they are in the page, to copy for each of the couple's events
  const cardTemplates = {};
  $$(".re-ceremony").forEach((card) => (cardTemplates[kindOf($("h3", card).textContent)] ??= card.cloneNode(true)));
  const answerTemplate = $(".re-answerCell")?.cloneNode(true);
  const dividerTemplate = $(".re-rowDivider")?.cloneNode(true);
  const mapSearch = (place, address) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([place, address].filter(Boolean).join(", "))}`;
  const shortDay = (day, year) => (day ? `${day.replace(/^(\w{3})\w*,/, "$1,")}${/\d{4}/.test(day) ? "" : ` ${year}`}` : "");
  const clock = (time) => time.replace(/\s+onwards$/i, "").replace(/\s*(am|pm)$/i, " $1").toUpperCase();

  const people = (line = "") => line.split(/\s*&\s*|\s+and\s+/i).map((name) => name.trim()).filter(Boolean);
  /** words: what stands before the name, above the grandparents, and above the parents (a typed "S/O" or "D/O" decides, else `parents`). */
  function fillFamily(sheet, words, first, line, elders) {
    const typed = line.match(/^\s*(S\/O|D\/O|Son of|Daughter of)\s*/i);
    const names = people(line.slice(typed ? typed[0].length : 0));
    const parts = (names[0] ?? "").replace(/\./g, "").split(/\s+/).filter(Boolean);
    const last = parts.length >= 3 && !first.includes(parts.at(-1)) ? parts.at(-1) : "";
    const person = $(".re-person", sheet);
    text(person, [words.title, first, last].filter(Boolean).join(" "));
    // "Son of / Daughter of" with the parents' names, then the grandparents when the couple gave them
    $$(".re-rel, .re-parent", sheet).forEach((el) => el.remove());
    let after = person;
    const add = (className, whose, ...parts) => {
      const p = document.createElement("p");
      p.className = className;
      p.dataset.of = whose;
      p.append(...parts);
      after.after(p);
      after = p;
    };
    const block = (whose, rel, names) => {
      if (!names.length) return;
      if (rel) add("re-rel", whose, rel);
      names.forEach((name, i) => {
        const and = document.createElement("span");
        and.className = "re-and";
        and.textContent = "&";
        add("re-parent", whose, ...(i ? [and] : []), name);
      });
    };
    block("parents", typed ? words[/^d/i.test(typed[1]) ? "daughter" : "son"] : words[words.parents], names);
    block("elders", words.elders, people(elders));
  }
  function letters(first, second) {
    const h = $(".re-heroNames");
    if (!h) return;
    const spans = (word, from) => [...word].map((ch, i) => `<span class="re-ch" style="--d: ${((from + i) * 0.09 + 0.3).toFixed(2)}s">${ch === " " ? "&nbsp;" : esc(ch)}</span>`).join("");
    h.setAttribute("aria-label", `${first} & ${second}`);
    h.innerHTML = `<span aria-hidden="true">${spans(first, 0)}</span><span class="re-amp" aria-hidden="true">${spans("&", first.length)}</span><span aria-hidden="true">${spans(second, first.length + 1)}</span>`;
  }

  /** own: the couple's own website, where React has already written the title, names and blessing on the cover picture. */
  function applyContent(d, own = false) {
    const names = `${d.first} & ${d.second}`;
    if (!own) {
      document.title = `${names} — Wedding Invitation`;
      opener.setAttribute("aria-label", `Open the wedding invitation of ${names}`);
      letters(d.first, d.second);
      $$(".rf-blessing, .re-heroBlessing").forEach((el) => {
        text(el, d.blessing);
        el.hidden = !d.blessing;
      });
    }
    const sheets = $$(".re-scrollWrap .re-sheetIn");
    const w = { reGroomTitle: "Chi.", reBrideTitle: "Kum.", reSonOf: "Son of", reDaughterOf: "Daughter of", reGrandsonOf: "Grandson of", reGranddaughterOf: "Granddaughter of",
      reHashtagTitle: "Hashtag", reShare: "Share your pictures with", ...d.w };
    if (sheets[0]) fillFamily(sheets[0], { title: w.reGroomTitle, parents: "son", son: w.reSonOf, daughter: w.reDaughterOf, elders: w.reGrandsonOf }, d.first, d.firstParents, d.firstElders);
    if (sheets[1]) fillFamily(sheets[1], { title: w.reBrideTitle, parents: "daughter", son: w.reSonOf, daughter: w.reDaughterOf, elders: w.reGranddaughterOf }, d.second, d.secondParents, d.secondElders);
    const compliments = $(".re-compliments");
    if (compliments) {
      compliments.replaceChildren(...(d.compliments ?? []).map((family) => Object.assign(document.createElement("li"), { textContent: family })));
      compliments.closest("section").hidden = !d.compliments?.length;
    }
    const board = $(".re-board h2");
    if (board) board.innerHTML = `${esc(d.first)} <i>&amp;</i> ${esc(d.second)}`;

    // the date: the frames' last value, the line under it, the calendar link and the countdown
    const reels = $$(".re-reel");
    [d.date.day, d.date.month, d.date.year].forEach((v, i) => reels[i] && text(reels[i].lastElementChild, v));
    text($(".re-afterReveal .re-when"), `${d.date.weekday} · ${d.date.time}`);
    const cal = $(".re-afterReveal a.re-button");
    if (cal && d.calendar) cal.href = d.calendar;
    if (count && d.date.iso) {
      count.dataset.countdown = d.date.iso;
      tick();
    }

    // photos (the couple's own where given) and the notes
    $$(".re-hung:not([data-clone]) img").forEach((img, i) => {
      if (d.photos?.[i]) img.src = d.photos[i];
      img.alt = `${d.first} and ${d.second}`;
    });
    // the second note on the wall carries the welcome heading
    if (d.welcomeTitle) text($$(".re-noteFrame:not([data-clone]) blockquote")[1], d.welcomeTitle);
    rebuildWall();

    // the ceremonies, three to a row with the lotus divider between rows
    const grids = $$(".re-eventGrid");
    const venue = $(".re-events .re-venue");
    if (venue && d.events) {
      grids.forEach((g) => g.parentElement.remove());
      for (let r = 0; r < d.events.length; r += 3) {
        const row = document.createElement("div");
        if (r && dividerTemplate) row.append(dividerTemplate.cloneNode(true));
        const grid = document.createElement("div");
        grid.className = "re-eventGrid";
        d.events.slice(r, r + 3).forEach((ev, i) => {
          const kind = kindOf(ev.title);
          const card = (cardTemplates[kind] ?? Object.values(cardTemplates)[0]).cloneNode(true);
          card.dataset.kind = kind;
          const art = w[`reArt${kind[0].toUpperCase()}${kind.slice(1)}`]; // the couple's picture for these events
          if (art) $(".re-cardPhoto", card).src = art;
          card.style.setProperty("--d", `${i * 0.22}s`);
          card.removeAttribute("data-in");
          text($("h3", card), ev.title);
          const place = ev.place || d.venue.name;
          text($(".re-locRow span", card), place);
          const pin = $(".re-pinBtn", card);
          pin.href = mapSearch(place, d.venue.address);
          pin.setAttribute("aria-label", `Map: ${place}`);
          text($(".re-whenRow b", card), shortDay(ev.day, d.date.year) || d.date.weekday);
          text($(".re-whenRow small", card), clock(ev.time));
          grid.append(card);
        });
        row.append(grid);
        venue.before(row);
      }
    }
    // the venue and its map
    text($(".re-venueText h3"), d.venue.name);
    text($(".re-venueText p:last-child"), d.venue.address);
    const map = $(".re-events iframe");
    if (map && d.venue.mapEmbed && map.src !== d.venue.mapEmbed) map.src = d.venue.mapEmbed;
    const directions = $(".re-events .pt-directions");
    if (directions && d.venue.directions) directions.href = d.venue.directions;

    // things to note: dress code, gifts, hashtag
    const notes = $$(".re-noteItem");
    const values = [d.dress, d.gifts, d.hashtag && { title: w.reHashtagTitle, text: `${w.reShare} ${d.hashtag}`.trim() }];
    notes.forEach((item, i) => {
      const v = values[i];
      item.hidden = !v?.text;
      if (v?.text) {
        text($("h3", item), v.title);
        text($("p", item), v.text);
      }
    });
    const noteSection = notes[0]?.closest("section");
    if (noteSection) noteSection.hidden = notes.every((item) => item.hidden);
    const small = $(".re-board small");
    if (small) {
      small.hidden = !d.hashtag;
      text(small, d.hashtag);
    }
    if (form && d.rsvpThanks) form.dataset.thanks = d.rsvpThanks;

    // RSVP: one row per ceremony
    const answers = $(".re-eventAnswers");
    if (answers && answerTemplate && d.events?.length) {
      answers.replaceChildren(
        ...d.events.map((ev, i) => {
          const cell = answerTemplate.cloneNode(true);
          text($("legend", cell), ev.title);
          $$("input", cell).forEach((input) => {
            input.name = `event-${i}-${ev.title}`;
            input.checked = false;
          });
          return cell;
        }),
      );
    }
    if (opener.checked) watchReveals();
  }
})();
