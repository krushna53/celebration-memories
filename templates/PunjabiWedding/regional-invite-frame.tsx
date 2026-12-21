import { build, esc } from "@/lib/regional-invite/build";
import { weddingToInviteConfig, type RegionalWeddingData } from "@/lib/regional-invite/from-wedding";

/**
 * The regional designs (Gujarati Bandhani, …): the standalone invite from everymoment-5-templates,
 * built from the wedding's data and shown full screen in an iframe. Everything (seal, ribbon,
 * scratch, curtains, carousels, RSVP) runs and scrolls inside the iframe; nothing of the site
 * chrome shows around it.
 */
/** Invite sections the couple can hide in Event Settings, like the other wedding designs. */
export type RegionalInviteSection = "date" | "fest" | "reception" | "story" | "reach" | "rsvp";

/** "Tag your photos" with a tap-to-copy hashtag, like the other designs, just before the closing. */
function hashtagSection(hashtag: string): string {
  const tag = esc(hashtag);
  return `<section id="hashtag" style="padding:56px 0 0;text-align:center"><div class="wrap">
      <div class="eyebrow" data-r>Tag your photos and be part of our story</div>
      <button type="button" class="btn" data-r style="--d:.15s;margin-top:18px;text-transform:none;letter-spacing:.06em;font-size:15px"
        onclick="navigator.clipboard&&navigator.clipboard.writeText(this.dataset.tag);this.querySelector('small').textContent='Copied'" data-tag="${tag}">${tag} <small style="font-size:10px;letter-spacing:.2em;text-transform:uppercase;opacity:.7">Tap to copy</small></button>
    </div></section>\n\n  `;
}

export function RegionalInviteFrame({ data, title, hide = [], hashtag, demoPhotos = true }: { data: RegionalWeddingData; title: string; hide?: RegionalInviteSection[]; hashtag?: string; demoPhotos?: boolean }) {
  const config = weddingToInviteConfig(data);
  let html = build(config);
  // Fetch the gate's envelope and the names arch right away (not after the font stylesheet), and open the font-file host early
  const art = `/punjabi-wedding/regional/${config.theme}`;
  html = html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n<link rel="preload" as="image" href="${art}/envelope.webp" fetchpriority="high">\n<link rel="preload" as="image" href="${art}/frame.webp">`);
  if (hashtag) html = html.replace('<section id="close"', `${hashtagSection(hashtag)}<section id="close"`);
  // Hidden with an extra style, never removed: the template's own script still finds every element.
  // A real couple without their own photo never gets the demo couple behind their names
  if (!demoPhotos && !data.couplePhoto) html += `\n<style>.arch .photo::before{display:none}</style>\n`;
  if (hide.length) html += `\n<style>${hide.map((id) => `#${id}`).join(",")}{display:none!important}</style>\n`;
  return (
    <iframe srcDoc={html} title={title} allow="autoplay; fullscreen; clipboard-write"
      style={{ position: "fixed", inset: 0, zIndex: 2147483000, width: "100%", height: "100dvh", border: 0, background: "#1b0f0c" }} />
  );
}
