"use client";

import { useState } from "react";
import { ImageIcon, Instagram, Linkedin, Mail, Plus, X } from "lucide-react";

import { inputClasses } from "@/features/mailer/components/ui";
import { cn } from "@/lib/utils";

/**
 * The LinkedIn / Instagram pieces shared by the Publish page and the Campaign
 * editor's "Also share on": network logos, hashtag chips and feed previews.
 */

export type SocialNetwork = "linkedin" | "instagram" | "email";

export const NETWORK_ACCENT: Record<SocialNetwork, string> = {
  linkedin: "#0a66c2",
  instagram: "#d62976",
  email: "#1e1b4b",
};

// ---- Hashtags: chips are read from (and written back into) the post text. ----

const TAG_RE = /#[\p{L}\p{N}_]+/gu;

export function tagsIn(text: string): string[] {
  return [...new Set(text.match(TAG_RE) ?? [])];
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function removeTag(text: string, tag: string): string {
  return text
    .replace(new RegExp(`[ \\t]*${escapeRe(tag)}(?![\\p{L}\\p{N}_])`, "gu"), "")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trimEnd();
}

export function addTag(text: string, raw: string): string {
  const word = raw.replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "");
  if (!word) return text;
  const tag = `#${word}`;
  if (tagsIn(text).some((t) => t.toLowerCase() === tag.toLowerCase())) return text;
  const trimmed = text.trimEnd();
  const lines = trimmed.split("\n");
  const last = lines[lines.length - 1] ?? "";
  // Last line is already only hashtags → add to it; otherwise start a hashtag line.
  if (last.trim() && last.replace(TAG_RE, "").trim() === "") return `${trimmed} ${tag}`;
  return trimmed ? `${trimmed}\n\n${tag}` : tag;
}

export function NetworkLogo({ n, size = 28, muted }: { n: SocialNetwork; size?: number; muted?: boolean }) {
  const Icon = n === "linkedin" ? Linkedin : n === "instagram" ? Instagram : Mail;
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center rounded-md text-white", muted && "opacity-60")}
      style={{
        width: size,
        height: size,
        background: n === "instagram" ? "linear-gradient(45deg,#feda75,#fa7e1e 35%,#d62976 65%,#4f5bd5)" : NETWORK_ACCENT[n],
      }}
    >
      <Icon size={Math.round(size * 0.55)} />
    </span>
  );
}

export function Hashtags({ text, onText }: { text: string; onText: (t: string) => void }) {
  const [adding, setAdding] = useState(false);
  const [value, setValue] = useState("");
  const tags = tagsIn(text);

  function commit() {
    if (value.trim()) onText(addTag(text, value));
    setValue("");
    setAdding(false);
  }

  return (
    <div>
      <p className="mb-1.5 text-sm font-semibold text-navy-950">Hashtags</p>
      <div className="flex flex-wrap items-center gap-2">
        {tags.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded-full bg-[#eaf2fb] py-1.5 pl-3.5 pr-2 text-sm text-[#0a66c2]">
            {t}
            <button type="button" aria-label={`Remove ${t}`} className="rounded-full p-0.5 hover:bg-[#0a66c2]/10" onClick={() => onText(removeTag(text, t))}>
              <X size={13} />
            </button>
          </span>
        ))}
        {adding ? (
          <input
            autoFocus
            aria-label="New hashtag"
            className={cn(inputClasses, "w-44 py-1.5")}
            value={value}
            placeholder="#Milestone"
            onChange={(e) => setValue(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commit();
              } else if (e.key === "Escape") {
                setValue("");
                setAdding(false);
              }
            }}
          />
        ) : (
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-full bg-navy-950/[0.05] px-3.5 py-1.5 text-sm text-navy-700/70 hover:bg-navy-950/[0.08]"
            onClick={() => setAdding(true)}
          >
            <Plus size={13} /> Add
          </button>
        )}
      </div>
    </div>
  );
}

export function CardImage({ src, tall, natural }: { src: string | null; tall?: boolean; natural?: boolean }) {
  if (!src) {
    return (
      <div className={cn("flex items-center justify-center bg-navy-950/[0.05] text-navy-700/40", tall ? "aspect-[4/5]" : "aspect-[1.91/1]")}>
        <ImageIcon size={22} />
      </div>
    );
  }
  if (natural) {
    // eslint-disable-next-line @next/next/no-img-element -- a picture of the email (blob: or public Storage URL)
    return <img src={src} alt="The post's picture" className="block h-auto w-full bg-white" />;
  }
  // eslint-disable-next-line @next/next/no-img-element -- public Storage URL of the generated card
  return <img src={src} alt="Celebration card" className={cn("w-full bg-navy-950/[0.04] object-contain", tall ? "aspect-[4/5]" : "aspect-[1.91/1]")} />;
}

export function LinkedInPreview({ text, image, author, natural }: { text: string; image: string | null; author: string; natural?: boolean }) {
  return (
    <div className="overflow-hidden rounded-xl border border-[#e0dfdc] bg-white text-[13px] text-[#1d1d1d]">
      <div className="flex items-center gap-2 px-3 pt-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#4f46e5] text-sm font-bold text-white">
          {author.slice(0, 1).toUpperCase()}
        </span>
        <div>
          <p className="font-semibold leading-tight">{author}</p>
          <p className="text-[11px] text-[#666]">now · 🌐</p>
        </div>
      </div>
      <p className="whitespace-pre-line px-3 py-2">{text || "…"}</p>
      <CardImage src={image} natural={natural} />
      <div className="flex justify-around border-t border-[#eee] py-2 text-xs font-semibold text-[#666]">
        <span>Like</span>
        <span>Comment</span>
        <span>Repost</span>
        <span>Send</span>
      </div>
    </div>
  );
}

export function InstagramPreview({ text, image, handle }: { text: string; image: string | null; handle: string }) {
  const name = handle.replace(/^@/, "");
  return (
    <div className="mx-auto max-w-sm overflow-hidden rounded-xl border border-[#dbdbdb] bg-white text-[13px] text-[#262626]">
      <div className="flex items-center gap-2 px-3 py-2">
        <span
          className="h-7 w-7 rounded-full p-[2px]"
          style={{
            background: "linear-gradient(45deg,#feda75,#d62976,#4f5bd5)",
          }}
        >
          <span className="block h-full w-full rounded-full border-2 border-white bg-[#4f46e5]" />
        </span>
        <p className="font-semibold">{name}</p>
      </div>
      <CardImage src={image} tall />
      <p className="px-3 pt-2 text-xs font-semibold">♡ Like · Comment · Share</p>
      <p className="whitespace-pre-line px-3 pb-3 pt-1">
        <b>{name}</b> {text || "…"}
      </p>
    </div>
  );
}
