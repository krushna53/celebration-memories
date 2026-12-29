"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, MessageCircle, Send, X } from "lucide-react";

import { MAX_MESSAGE, type AssistantReply } from "@/lib/assistant/chat";
import { WIZARD_LEAD_NOTIFICATION } from "@/lib/constants";
import { cn } from "@/lib/utils";

interface Message extends Partial<Omit<AssistantReply, "reply">> {
  role: "user" | "assistant";
  content: string;
}

const STORAGE_KEY = "em_assistant_chat";
const KEEP = 40;
const GREETING: Message = {
  role: "assistant",
  content: "Hi, what are you planning? Tell me a little about it and I’ll help you find the simplest way to do it.",
  suggestions: ["A wedding invitation", "A birthday party", "Emails for my business", "What does it cost?"],
};
const PROBLEM: Message = {
  role: "assistant",
  content: "Sorry, I couldn’t answer that just now. You can try again, or message us on WhatsApp and a person will help.",
  handoff: "a question from the website",
};
const LIMIT: Message = {
  role: "assistant",
  content: "We’ve covered a lot in the last hour, so I need a short break. Message us on WhatsApp and a person will carry on from here.",
  handoff: "a question from the website",
};

function whatsappUrl(topic?: string | null): string {
  const text = topic ? `Hi, I was on the EveryMoment website and would like help with: ${topic}` : "Hi, I was on the EveryMoment website and would like some help.";
  return `https://wa.me/${WIZARD_LEAD_NOTIFICATION.whatsappDigits}?text=${encodeURIComponent(text)}`;
}

/**
 * The EveryMoment assistant on the platform's own pages. It talks to
 * /api/assistant; buttons under a reply come from the server's fixed list of
 * products and open the normal checkout pages. The conversation lives in this
 * tab only.
 */
export function AssistantWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([GREETING]);
  const [draft, setDraft] = useState("");
  const [waiting, setWaiting] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  // A button in the chat opens another page, so the conversation has to survive that.
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "null") as Message[] | null;
      if (Array.isArray(saved) && saved.length) setMessages(saved);
    } catch { /* storage is blocked or unreadable */ }
  }, []);

  useEffect(() => {
    if (open) {
      // Not on phones: the keyboard would cover the greeting.
      if (window.matchMedia("(min-width: 768px)").matches) input.current?.focus();
    } else if (wasOpen.current) launcher.current?.focus();
    wasOpen.current = open;
  }, [open]);

  useEffect(() => {
    if (open) log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [open, messages, waiting]);

  function save(next: Message[]) {
    setMessages(next);
    try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next.slice(-KEEP))); } catch { /* storage is blocked */ }
  }

  async function send(text: string) {
    const content = text.trim();
    if (!content || waiting) return;
    const asked: Message[] = [...messages, { role: "user", content }];
    save(asked);
    setDraft("");
    setWaiting(true);
    let reply: Message;
    try {
      const history = asked.filter((m) => m !== GREETING && m.content !== PROBLEM.content).slice(-KEEP);
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history.map((m) => ({ role: m.role, content: m.content })) }),
      });
      if (response.ok) {
        const { reply: answer, ...rest } = (await response.json()) as AssistantReply;
        reply = { role: "assistant", content: answer, ...rest };
      } else reply = response.status === 429 ? LIMIT : PROBLEM;
    } catch {
      reply = PROBLEM;
    }
    save([...asked, reply]);
    setWaiting(false);
  }

  if (!open) {
    return (
      <button ref={launcher} type="button" onClick={() => setOpen(true)} aria-label="Ask a question" data-floating
        className="fixed bottom-5 right-5 z-40 flex h-14 items-center gap-2 rounded-full bg-navy-950 px-5 text-sm font-medium text-ivory-50 shadow-lg transition-[filter] duration-300 hover:brightness-125">
        <MessageCircle size={20} aria-hidden="true" className="text-gold-400" />
        <span className="max-sm:sr-only">Ask us</span>
      </button>
    );
  }

  return (
    <section data-floating aria-label="EveryMoment assistant" onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}
      className="fixed inset-x-3 bottom-3 z-50 flex h-[min(36rem,calc(100dvh-1.5rem))] flex-col overflow-hidden rounded-2xl border border-navy-950/10 bg-ivory-50 shadow-2xl sm:inset-x-auto sm:bottom-5 sm:right-5 sm:w-[24rem]">
      <header className="flex items-center justify-between gap-3 bg-navy-950 py-2 pl-4 pr-2 text-ivory-50">
        <div>
          <h2 className="font-display text-base leading-tight">EveryMoment</h2>
          <p className="text-xs text-ivory-100/75">AI assistant</p>
        </div>
        <div className="flex items-center">
          <a href={whatsappUrl()} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center rounded-full px-3 text-sm underline underline-offset-4 hover:text-gold-300">Talk to a person</a>
          <button type="button" onClick={() => setOpen(false)} aria-label="Close chat" className="flex h-11 w-11 items-center justify-center rounded-full hover:text-gold-300"><X size={18} /></button>
        </div>
      </header>

      <div ref={log} role="log" aria-live="polite" className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 text-[0.9375rem] leading-relaxed text-navy-950">
        {messages.map((m, i) => {
          const latest = i === messages.length - 1;
          return (
            <div key={i} className={m.role === "user" ? "flex justify-end" : ""}>
              <p className={cn("w-fit max-w-[88%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2.5", m.role === "user" ? "rounded-br-md bg-navy-950 text-ivory-50" : "rounded-bl-md bg-white shadow-sm")}>
                <span className="sr-only">{m.role === "user" ? "You: " : "Assistant: "}</span>{m.content}
              </p>
              {m.offers?.map((offer) => (
                <Link key={offer.id} href={offer.href} onClick={() => { if (window.matchMedia("(max-width: 639px)").matches) setOpen(false); }}
                  className="mt-2 flex max-w-[88%] items-center justify-between gap-3 rounded-xl bg-white p-3.5 ring-1 ring-gold-600/60 hover:ring-2">
                  <span>
                    <span className="block font-semibold">{offer.title}</span>
                    <span className="block text-sm text-navy-700">{offer.price}. {offer.note}</span>
                    <span className="mt-1.5 flex items-center gap-1 text-sm font-semibold underline underline-offset-4">{offer.button}<ArrowRight size={14} aria-hidden="true" /></span>
                  </span>
                </Link>
              ))}
              {m.handoff ? (
                <a href={whatsappUrl(m.handoff)} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#0b6b4f] px-4 text-sm font-semibold text-white hover:brightness-110">
                  <MessageCircle size={16} aria-hidden="true" />Continue on WhatsApp
                </a>
              ) : null}
              {latest && !waiting && m.suggestions?.length ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {m.suggestions.map((s) => (
                    <button key={s} type="button" onClick={() => void send(s)} className="min-h-10 rounded-full px-3.5 text-sm ring-1 ring-inset ring-navy-950/25 hover:bg-white hover:ring-navy-950/50">{s}</button>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
        {waiting ? (
          <p className="flex w-fit gap-1 rounded-2xl rounded-bl-md bg-white px-4 py-3.5 shadow-sm">
            <span className="sr-only">Writing a reply</span>
            {[0, 1, 2].map((dot) => <span key={dot} aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-navy-700/60 motion-safe:animate-pulse" style={{ animationDelay: `${dot * 200}ms` }} />)}
          </p>
        ) : null}
      </div>

      <form className="border-t border-navy-950/10 bg-white p-3" onSubmit={(e) => { e.preventDefault(); void send(draft); }}>
        <div className="flex items-end gap-2">
          <label htmlFor="assistant-input" className="sr-only">Your message</label>
          <textarea id="assistant-input" ref={input} rows={1} value={draft} maxLength={MAX_MESSAGE} placeholder="Type your question"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(draft); } }}
            className="max-h-28 min-h-11 flex-1 resize-none rounded-xl px-3 py-2.5 text-base text-navy-950 ring-1 ring-navy-950/35 [field-sizing:content] focus:outline-none focus:ring-2 focus:ring-gold-600" />
          <button type="submit" disabled={waiting || !draft.trim()} aria-label="Send" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-navy-950 text-ivory-50 disabled:opacity-40"><Send size={17} /></button>
        </div>
        <p className="mt-2 text-xs text-navy-700">AI can make mistakes. Please don&rsquo;t share card numbers or OTPs. <Link href="/privacy" className="underline underline-offset-2">Privacy</Link></p>
      </form>
    </section>
  );
}
