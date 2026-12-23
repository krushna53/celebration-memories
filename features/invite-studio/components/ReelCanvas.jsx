"use client";
import { useEffect, useRef, useState } from "react";
import { cachedImage, useInviteImages } from "@/features/invite-studio/components/InviteCanvas";
import { noSave, paintPreview } from "@/features/invite-studio/lib/preview-paint";
import { ReelRenderer } from "@/features/invite-studio/lib/reels";
import { ensureFonts } from "@/features/invite-studio/lib/renderer";
export function usePhotoImages(srcs) {
    const [imgs, setImgs] = useState([]);
    const key = srcs.join("|");
    useEffect(() => {
        let alive = true;
        Promise.all(srcs.map((s) => cachedImage(s).catch(() => null))).then((list) => alive && setImgs(list.filter(Boolean)));
        return () => { alive = false; };
    }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
    return imgs;
}
export function useReelInput(p) {
    const images = useInviteImages(p.design, p.details);
    const photos = usePhotoImages(p.photoSrcs);
    return { kind: p.kind, design: p.design, details: p.details, events: p.events, photos, art: images.art, photo: images.photo };
}
export default function ReelCanvas(props) {
    const { playing, restartKey = 0, music, muted, loop = true, onEnded, className, protect = false, marked = true } = props;
    const canvasRef = useRef(null);
    const rendererRef = useRef(null);
    const markedRef = useRef(marked);
    markedRef.current = marked;
    const input = useReelInput(props);
    const [fontsReady, setFontsReady] = useState(false);
    const audioRef = useRef(null);
    useEffect(() => {
        if (!canvasRef.current)
            return;
        // protect: draw full size off the page and show a small copy, watermarked until paid
        const source = protect ? document.createElement("canvas") : canvasRef.current;
        const renderer = new ReelRenderer(source);
        if (protect) {
            const draw = renderer.draw.bind(renderer);
            renderer.draw = (...args) => { draw(...args); paintPreview(canvasRef.current, source, markedRef.current); };
        }
        rendererRef.current = renderer;
        // handy for debugging / automated previews
        if (process.env.NODE_ENV !== "production") window.__reelRenderer = renderer;
    }, []); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => {
        let alive = true;
        setFontsReady(false);
        ensureFonts(props.design).then(() => alive && setFontsReady(true));
        return () => { alive = false; };
    }, [props.design.fonts]); // eslint-disable-line react-hooks/exhaustive-deps
    rendererRef.current?.setInput(input);
    // paused: show a poster frame
    useEffect(() => {
        const r = rendererRef.current;
        if (!r || playing)
            return;
        r.setInput(input);
        r.draw(r.posterTime);
    }, [input, playing, fontsReady, marked]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => {
        const r = rendererRef.current;
        if (!playing || !r)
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
            const d = r.duration;
            let t = (performance.now() - start) / 1000;
            if (t > d + 0.6) {
                if (!loop) {
                    r.draw(d - 0.01);
                    onEnded?.();
                    return;
                }
                start = performance.now();
                t = 0;
                startAudio();
            }
            r.draw(Math.min(t, d - 0.01));
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => { cancelAnimationFrame(raf); stopAudio(); };
    }, [playing, restartKey, music, muted, loop]); // eslint-disable-line react-hooks/exhaustive-deps
    return <canvas ref={canvasRef} className={className} {...(protect ? noSave : {})} aria-label={`${props.details.title} reel for ${props.details.brideName} and ${props.details.groomName}`}/>;
}
