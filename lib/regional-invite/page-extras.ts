/**
 * What the regional invite does beyond its template (template.ts, a copy that stays as it is), added to the finished page.
 */

/**
 * A computer shows every ceremony and story photo side by side; swiping, its line and its dots are for phones and tablets.
 * Below 768px (also the editor's Mobile preview) it stays the phone's page.
 */
const STYLE = `<style>.eyebrow::after{transform-origin:center}
@media (min-width:768px) and (hover:hover) and (pointer:fine){
.rail{flex-wrap:wrap;justify-content:center;gap:28px 24px;max-width:1480px;margin-inline:auto;padding:36px 32px 28px;overflow:visible;scroll-snap-type:none;perspective:none}
.rail .card,.rail .card.active{transform:none!important;opacity:1!important;--p:0!important;box-shadow:0 26px 44px -24px rgba(74,44,64,.6),0 0 0 1px rgba(176,138,82,.3)}
.rail .card.active .art .glyph{transform:none}.rail .card.active .art::after{animation:none}.story .card p{clip-path:none}
#fest .dots,#fest .swipe,#story .dots,#story .swipe{display:none}
}</style>`;

/**
 * Once the seal and ribbon are open the page glides down at reading pace, like the other designs (their hook:
 * features/sacred-garden/components/garden/useAutoScroll.js), resting as each section reaches the top; it pulls the
 * tassel on the way, so the date shows. The guest's own touch, wheel, key or scroll stops it for good (the music's
 * button does not), and it never runs for people who ask their device for reduced motion.
 */
const SCROLL = `<script>(() => {
  const SPEED = 45, REST = 3000, START = 5000, body = document.body;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const begin = () => {
    let y = 0, last = 0, until = 0, stopped = false; const passed = new Set(), sections = [...document.querySelectorAll('section[id]')];
    const own = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
    const stop = (e) => { if (e && e.target.closest && e.target.closest('#music')) return;
      stopped = true; own.forEach((type) => removeEventListener(type, stop, true)); removeEventListener('scroll', moved); };
    const moved = () => { if (Math.abs(scrollY - Math.round(y)) > 3) stop(); };
    const step = (now) => { if (stopped) return; requestAnimationFrame(step);
      const dt = last ? Math.min(100, now - last) : 0; last = now; if (now < until) return;
      for (const el of sections) { if (passed.has(el) || !el.offsetHeight || el.getBoundingClientRect().top > 2) continue;
        passed.add(el); if (y < 10) continue;
        until = now + REST; if (el.id === 'date' && !document.querySelector('.scroll.done')) { document.querySelector('#tassel').click(); until += REST; } return; }
      const end = document.documentElement.scrollHeight - innerHeight; if (y >= end - 1) return stop();
      y = Math.min(end, y + SPEED * dt / 1000); scrollTo({ top: Math.round(y), behavior: 'instant' }); };
    own.forEach((type) => addEventListener(type, stop, { capture: true, passive: true }));
    setTimeout(() => { if (stopped) return; y = scrollY; addEventListener('scroll', moved, { passive: true }); requestAnimationFrame(step); }, START);
  };
  new MutationObserver((_, seen) => { if (body.classList.contains('locked')) return; seen.disconnect(); begin(); }).observe(body, { attributes: true, attributeFilter: ['class'] });
})();</script>`;

/** autoScroll: off in the editor's preview and when the couple turned it off. */
export function withPageExtras(html: string, autoScroll: boolean): string {
  return `${html}\n${STYLE}\n${autoScroll ? SCROLL : ""}`;
}
