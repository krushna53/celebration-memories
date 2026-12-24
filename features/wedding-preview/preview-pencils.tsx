"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";
import EditPencils, { pencilStyles } from "@/features/sacred-garden/EditPencils";
import palace from "@/templates/PunjabiWedding/palace-v2.module.css";
import { spotsOnPage, weddingSpot } from "./edit-spots";
import { readMessage, type FromFrame, type ToFrame } from "./preview-link";

/**
 * The editor's side of the invitation inside its preview frame: a pencil on every section, text and picture, and the
 * couple's changes shown on the page as it stands, without loading it again.
 */
export function PreviewPencils({ theme }: { theme: string }) {
  const router = useRouter(), search = useSearchParams().toString();
  const [inEditor, setInEditor] = useState(false);
  const [editing, setEditing] = useState("");
  const [styles, setStyles] = useState("");
  /** A regional invite is a page of its own inside this one. */
  const [inside, setInside] = useState<HTMLElement | null>(null);
  const spots = useMemo(() => spotsOnPage(theme), [theme]);

  useEffect(() => {
    if (window.parent === window) return;
    let heard = false;
    const listen = (event: MessageEvent) => {
      const message = readMessage<ToFrame>(event, window.parent, "wedding-editor");
      if (!message) return;
      setInEditor(true);
      if (!heard) window.parent.postMessage({ source: "wedding-preview" } satisfies FromFrame, window.location.origin);
      heard = true;
      setEditing(message.editing);
      const next = new URL(message.url, window.location.href);
      if (next.search !== window.location.search) router.replace(next.pathname + next.search, { scroll: false });
    };
    window.addEventListener("message", listen);
    window.parent.postMessage({ source: "wedding-preview" } satisfies FromFrame, window.location.origin);
    return () => window.removeEventListener("message", listen);
  }, [router]);

  useEffect(() => {
    setStyles(pencilStyles());
    const find = () => {
      const body = document.querySelector<HTMLIFrameElement>("iframe[data-regional='shown']")?.contentDocument?.body;
      setInside(body?.querySelector("[data-edit]") ? body : null);
    };
    find();
    const timer = window.setInterval(find, 200);
    return () => window.clearInterval(timer);
  }, []);

  // After a change: what is new on the page does not wait to be scrolled to, and the drawn frames fit the new text
  const [first] = useState(search);
  useEffect(() => {
    if (search === first) return;
    document.querySelectorAll("[data-reveal]").forEach((one) => one.classList.add(palace.revealed!));
    document.querySelectorAll(".reveal").forEach((one) => one.classList.add("in-view"));
    window.dispatchEvent(new Event("resize"));
  }, [search, first]);

  if (!inEditor) return null;
  const regional = Boolean(document.querySelector("iframe[data-regional]"));
  const edit = (id: string) => {
    const at = (inside?.ownerDocument ?? document).querySelector(`[data-piece="${CSS.escape(id)}"]`)?.getBoundingClientRect().top ?? 0;
    const low = Boolean(weddingSpot(theme, id)?.opening) && at > (inside?.ownerDocument.defaultView ?? window).innerHeight * 0.5;
    // The words as they stand, for the ones the design works out by itself
    const words = Object.fromEntries([...(inside?.ownerDocument ?? document).querySelectorAll<HTMLElement>("[data-edit]")]
      .flatMap((one) => one.dataset.edit!.includes(" ") ? [] : [[one.dataset.edit!, one.textContent?.trim() ?? ""]]));
    window.parent.postMessage({ source: "wedding-preview", edit: id, low, words } satisfies FromFrame, window.location.origin);
  };
  const pencils = <div style={{ "--pencil-over": 5000 } as React.CSSProperties}><EditPencils spots={spots} editing={editing} onEdit={edit} openingIn="dialog[open]" /></div>;
  if (!regional) return pencils;
  return inside && createPortal(<><style>{styles}</style>{pencils}</>, inside);
}
