import { WeddingImage } from "./wedding-image";

/** The blessing / God's name line above the invitation, in the design's own ink. */
export function BlessingLine({ text }: { text?: string }) {
  if (!text) return null;
  return <p data-blessing="" data-edit="blessing" style={{ margin: "0 0 12px", fontSize: "1.05rem", lineHeight: 1.6, letterSpacing: ".04em", overflowWrap: "anywhere" }}>{text}</p>;
}

/** A photo or video the couple added (venue, closing): centred and never cropped, or across the full width. */
export function WeddingMedia({ src, alt, id, video = false, wide = false }: { src: string; alt: string; id: string; video?: boolean; wide?: boolean }) {
  const look = wide
    ? { display: "block", width: "100%", height: "auto" }
    : { display: "block", width: "auto", height: "auto", maxWidth: "min(100%, 760px)", maxHeight: "80vh", margin: "0 auto", borderRadius: 16, boxShadow: "0 14px 40px rgba(60, 30, 20, .18)" };
  return (
    <section id={id} style={{ padding: wide ? 0 : "28px 20px", textAlign: "center" }}>
      {video
        ? <video data-edit="closingVideo" src={src} aria-label={alt} controls playsInline preload="metadata" style={look} />
        : <WeddingImage data-edit={id === "venue-photo" ? "venuePhoto" : "closingPhoto"} src={src} alt={alt} width={1200} height={800} unoptimized loading="lazy" fallback={null} style={look} />}
    </section>
  );
}
