"use client";
import { useEffect, useRef, useState } from "react";
import { VIDEO_SECONDS } from "@/features/invite-studio/lib/invite-design";
import { noSave, paintPreview } from "@/features/invite-studio/lib/preview-paint";
import { InviteRenderer, ensureFonts, loadImage } from "@/features/invite-studio/lib/renderer";
const imageCache = new Map();
export function cachedImage(src) {
    if (!imageCache.has(src))
        imageCache.set(src, loadImage(src));
    return imageCache.get(src);
}
export function useInviteImages(design, details) {
    const artSrc = design.background.kind === "image" ? design.background.src : "";
    const photoSrc = details.couplePhoto ?? "";
    const [images, setImages] = useState({ art: null, photo: null, key: "" });
    useEffect(() => {
        let alive = true;
        const key = `${artSrc}|${photoSrc}`;
        Promise.all([artSrc ? cachedImage(artSrc).catch(() => null) : null, photoSrc ? cachedImage(photoSrc).catch(() => null) : null]).then(([art, photo]) => {
            if (alive)
                setImages({ art, photo, key });
        });
        return () => { alive = false; };
    }, [artSrc, photoSrc]);
    return images;
}
export default function InviteCanvas({ design, details, mode, playing, restartKey = 0, music, muted, loop = true, onEnded, className, protect = false, marked = true }) {
    const canvasRef = useRef(null);
    const rendererRef = useRef(null);
    const markedRef = useRef(marked);
    markedRef.current = marked;
    const images = useInviteImages(design, details);
    const [fontsReady, setFontsReady] = useState(false);
    const audioRef = useRef(null);
    useEffect(() => {
        if (!canvasRef.current)
            return;
        // protect: draw full size off the page and show a small copy, watermarked until paid
        const source = protect ? document.createElement("canvas") : canvasRef.current;
        const renderer = new InviteRenderer(source);
        if (protect) {
            const draw = renderer.draw.bind(renderer);
            renderer.draw = (...args) => { draw(...args); paintPreview(canvasRef.current, source, markedRef.current); };
        }
        rendererRef.current = renderer;
        // handy for debugging / automated previews
        if (process.env.NODE_ENV !== "production") window.__inviteRenderer = renderer;
    }, []); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => {
        let alive = true;
        setFontsReady(false);
        ensureFonts(design).then(() => alive && setFontsReady(true));
        return () => { alive = false; };
    }, [design.fonts]); // eslint-disable-line react-hooks/exhaustive-deps
    // keep renderer input current
    const r = rendererRef.current;
    if (r)
        r.setInput({ design, details, art: images.art, photo: images.photo });
    // static card / paused video
    useEffect(() => {
        const rr = rendererRef.current;
        if (!rr || (mode === "video" && playing))
            return;
        rr.setInput({ design, details, art: images.art, photo: images.photo });
        if (mode === "card")
            rr.draw(VIDEO_SECONDS, { still: true });
        else
            rr.draw(VIDEO_SECONDS - 1.2);
    }, [design, details, images, mode, playing, fontsReady, marked]);
    // animation loop
    useEffect(() => {
        if (mode !== "video" || !playing)
            return;
        let raf = 0;
        let start = performance.now();
        const stopAudio = () => {
            try {
                audioRef.current?.src?.stop();
            }
            catch { /* already stopped */ }
            if (audioRef.current)
                audioRef.current.src = null;
        };
        const startAudio = () => {
            stopAudio();
            if (!music || muted)
                return;
            if (!audioRef.current)
                audioRef.current = { ctx: new AudioContext(), src: null };
            const a = audioRef.current;
            void a.ctx.resume();
            const src = a.ctx.createBufferSource();
            src.buffer = music;
            src.connect(a.ctx.destination);
            src.start();
            a.src = src;
        };
        startAudio();
        const tick = () => {
            let t = (performance.now() - start) / 1000;
            if (t > VIDEO_SECONDS + 0.8) {
                if (!loop) {
                    rendererRef.current?.draw(VIDEO_SECONDS - 0.01);
                    onEnded?.();
                    return;
                }
                start = performance.now();
                t = 0;
                startAudio();
            }
            rendererRef.current?.draw(Math.min(t, VIDEO_SECONDS - 0.01));
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => { cancelAnimationFrame(raf); stopAudio(); };
    }, [mode, playing, restartKey, music, muted, loop]); // eslint-disable-line react-hooks/exhaustive-deps
    return <canvas ref={canvasRef} className={className} {...(protect ? noSave : {})} aria-label={`${details.title} invitation for ${details.brideName} and ${details.groomName}`}/>;
}
