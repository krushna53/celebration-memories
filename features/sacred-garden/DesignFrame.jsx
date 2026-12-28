"use client";
import { useEffect, useRef } from "react";
import { WI } from "@/features/invite-studio/lib/routes.mjs";

const MAKER = "website-maker", FRAME = "website-maker-frame";
// files these designs never show; an uploaded one can be tens of MB, so it is not sent on every key press
const UNUSED = { couplePhoto: "", closingVideo: "", introVideo: "", introVideoDesktop: "" };

/**
 * The maker's live preview of a design that is a full page of its own (its styles and opening need the whole window):
 * /weddings/websites/create/frame shows it, and gets the form from here as the couple type.
 * cover: with the opening and the music, as a guest sees it.
 * pencils: an edit pencil on every section; a click calls onEdit(id), and `editing` marks the section being edited.
 */
export default function DesignFrame({ form, cover = false, pencils = false, editing = "", onEdit, className }) {
  const frame = useRef(null);
  const latest = useRef(null);
  latest.current = { form, pencils, editing, onEdit };
  const post = () => frame.current?.contentWindow?.postMessage({
    source: MAKER, form: { ...latest.current.form, ...UNUSED, ...(cover ? {} : { music: "" }) },
    pencils: latest.current.pencils, editing: latest.current.editing,
  }, window.location.origin);
  useEffect(() => {
    const listen = (event) => {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow || event.data?.source !== FRAME) return;
      if (event.data.edit) latest.current.onEdit?.(event.data.edit);
      else post();
    };
    window.addEventListener("message", listen);
    return () => window.removeEventListener("message", listen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // also once at the start: the frame can be ready, and have asked, before this page listens
  useEffect(() => {
    const timer = window.setTimeout(post, 200);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, pencils, editing]);
  return <iframe ref={frame} className={className} title="Your website" allow="autoplay"
    src={`${WI}/websites/create/frame?design=${form.showcase}${cover ? "&cover=1" : ""}`} />;
}

/** The other side: asks the maker for the form and passes its message ({ form, pencils, editing }) to setMessage. */
export function useFramedForm(setMessage) {
  useEffect(() => {
    const listen = (event) => {
      if (event.origin === window.location.origin && event.source === window.parent && event.data?.source === MAKER) setMessage(event.data);
    };
    window.addEventListener("message", listen);
    if (window.parent !== window) window.parent.postMessage({ source: FRAME }, window.location.origin);
    return () => window.removeEventListener("message", listen);
  }, [setMessage]);
}

/** A pencil was clicked in the frame. */
export const askToEdit = (id) => window.parent.postMessage({ source: FRAME, edit: id }, window.location.origin);
