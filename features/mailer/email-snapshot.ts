"use client";

/**
 * A picture of an email, made in the admin's browser — so the LinkedIn /
 * Instagram post shows exactly the email that went out.
 *
 * How: the email's HTML is laid out in a hidden same-origin iframe (to
 * measure it and to inline its images as data: URLs — a picture drawn from
 * SVG can't load outside images), then serialised into an SVG
 * <foreignObject>, drawn onto a canvas and exported as JPEG. No library: the
 * same technique html-to-image uses. Images that can't be fetched (no CORS)
 * are left out of the picture rather than failing it.
 */

const EMAIL_WIDTH = 640;
const SCALE = 2;
/** Very long emails are cut here (CSS px) — a social image that tall is unreadable anyway. */
const MAX_HEIGHT = 4000;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function inlineImages(doc: Document): Promise<void> {
  await Promise.all(
    Array.from(doc.images).map(async (img) => {
      const src = img.getAttribute("src") ?? "";
      if (!src || src.startsWith("data:")) return;
      try {
        const res = await fetch(img.src, { mode: "cors", credentials: "omit" });
        if (!res.ok) throw new Error(String(res.status));
        img.setAttribute("src", await blobToDataUrl(await res.blob()));
        img.removeAttribute("srcset");
        await img.decode().catch(() => undefined);
      } catch {
        // Can't be read from here (no CORS): leave the space empty rather than break the picture.
        img.style.visibility = "hidden";
      }
    }),
  );
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("The email couldn't be drawn as a picture."));
    img.src = src;
  });
}

/** Draws `html` (a whole email document) at email width; returns the canvas (2× for sharpness). */
export async function drawEmail(html: string): Promise<HTMLCanvasElement> {
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-same-origin");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = `position:fixed;left:-10000px;top:0;width:${EMAIL_WIDTH}px;height:200px;border:0;visibility:hidden;`;
  // srcdoc and onload before it joins the page, so the wait is for the email and not an empty about:blank.
  const loaded = new Promise<void>((resolve) => {
    frame.onload = () => resolve();
  });
  frame.srcdoc = html;
  document.body.appendChild(frame);
  try {
    await loaded;
    const doc = frame.contentDocument;
    if (!doc?.documentElement) throw new Error("The email couldn't be drawn as a picture.");
    await inlineImages(doc);
    await doc.fonts?.ready.catch(() => undefined);

    const height = Math.min(MAX_HEIGHT, Math.max(200, Math.ceil(doc.documentElement.scrollHeight)));
    const markup = new XMLSerializer().serializeToString(doc.documentElement);
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${EMAIL_WIDTH}" height="${height}">` +
      `<foreignObject x="0" y="0" width="100%" height="100%">${markup}</foreignObject></svg>`;
    const picture = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);

    const canvas = document.createElement("canvas");
    canvas.width = EMAIL_WIDTH * SCALE;
    canvas.height = height * SCALE;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Your browser can't make the picture.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(SCALE, SCALE);
    ctx.drawImage(picture, 0, 0, EMAIL_WIDTH, height);
    return canvas;
  } finally {
    frame.remove();
  }
}

/**
 * Instagram only takes images between 4:5 (tall) and 1.91:1 (wide): the email
 * goes on a 1080×1350 frame, scaled to fit, on a soft background.
 */
export function instagramFrame(email: HTMLCanvasElement, background = "#f3f1ee"): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const pad = 48;
  const scale = Math.min((canvas.width - pad * 2) / email.width, (canvas.height - pad * 2) / email.height);
  const w = email.width * scale;
  const h = email.height * scale;
  ctx.shadowColor = "rgba(0,0,0,0.12)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 6;
  ctx.drawImage(email, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  return canvas;
}

/**
 * LinkedIn shows tall images too, but very tall ones get cut in the feed:
 * keep it at most 1:2.5 (anything below is cropped off — the top of the email
 * is what matters), on a white background.
 */
export function linkedinFrame(email: HTMLCanvasElement): HTMLCanvasElement {
  const maxHeight = Math.round(email.width * 2.5);
  if (email.height <= maxHeight) return email;
  const canvas = document.createElement("canvas");
  canvas.width = email.width;
  canvas.height = maxHeight;
  canvas.getContext("2d")!.drawImage(email, 0, 0);
  return canvas;
}

export function canvasToJpeg(canvas: HTMLCanvasElement, quality = 0.9): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The picture couldn't be saved."))), "image/jpeg", quality);
    } catch {
      // A canvas "tainted" by an image the browser wouldn't share can't be exported.
      reject(new Error("The picture couldn't be made because of an image in the email — use a simple card instead."));
    }
  });
}
