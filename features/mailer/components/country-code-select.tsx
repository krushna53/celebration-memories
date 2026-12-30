"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { inputClasses } from "@/features/mailer/components/ui";
import { CALLING_CODES } from "@/lib/phone-countries";
import { cn } from "@/lib/utils";

/** The country that stands for a code several countries share (its rules clean up the typed number). */
const MAIN_COUNTRIES = ["US", "GB", "AU", "IT", "RU", "NO", "FI", "MA", "GP", "CW", "RE", "SH"];

/** Every calling code once, smallest first. */
const OPTIONS = [...new Set(Object.values(CALLING_CODES))]
  .sort((a, b) => Number(a) - Number(b))
  .map((code) => ({
    code,
    country: MAIN_COUNTRIES.find((c) => CALLING_CODES[c] === code) ?? Object.keys(CALLING_CODES).find((c) => CALLING_CODES[c] === code)!,
  }));

/** Calling code picker showing codes only ("+91"), in a short scrolling list. `value` is a country, e.g. "IN". */
export function CountryCodeSelect({ value, onChange }: { value: string; onChange: (country: string) => void }) {
  const selected = Math.max(0, OPTIONS.findIndex((o) => o.code === CALLING_CODES[value]));
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(selected);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: "", at: 0 });

  // Scrolls the list only, never the dialog around it.
  useEffect(() => {
    const ul = list.current;
    const li = ul?.children[active] as HTMLElement | undefined;
    if (!open || !ul || !li) return;
    if (li.offsetTop < ul.scrollTop) ul.scrollTop = li.offsetTop;
    else if (li.offsetTop + li.offsetHeight > ul.scrollTop + ul.clientHeight) ul.scrollTop = li.offsetTop + li.offsetHeight - ul.clientHeight;
  }, [open, active]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  function show() {
    setActive(selected);
    setOpen(true);
  }

  function choose(index: number) {
    onChange(OPTIONS[index]!.country);
    setOpen(false);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape" && open) {
      // Closes the list, not the whole dialog.
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return show();
      setActive((i) => Math.min(OPTIONS.length - 1, Math.max(0, i + (e.key === "ArrowDown" ? 1 : -1))));
    } else if ((e.key === "Enter" || e.key === " ") && open) {
      e.preventDefault();
      choose(active);
    } else if (/^\d$/.test(e.key)) {
      // Typing a code jumps to it.
      const now = Date.now();
      typed.current = { text: now - typed.current.at < 1000 ? typed.current.text + e.key : e.key, at: now };
      const found = OPTIONS.findIndex((o) => o.code.startsWith(typed.current.text));
      setOpen(true);
      if (found >= 0) setActive(found);
    }
  }

  return (
    <div ref={box} className="relative w-24 shrink-0" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <button
        type="button"
        role="combobox"
        aria-label={`Country code +${OPTIONS[selected]!.code}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls="country-code-list"
        aria-activedescendant={open ? `country-code-${OPTIONS[active]!.code}` : undefined}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        className={cn(inputClasses, "flex items-center justify-between gap-1")}
      >
        +{OPTIONS[selected]!.code}
        <ChevronDown size={15} aria-hidden="true" className={cn("shrink-0 text-navy-700/60 transition-transform", open && "rotate-180")} />
      </button>
      {open ? (
        <ul
          ref={list}
          id="country-code-list"
          role="listbox"
          aria-label="Country code"
          // Keeps focus on the button, so the list isn't closed before the click lands.
          onMouseDown={(e) => e.preventDefault()}
          className="absolute left-0 top-full z-10 mt-1 max-h-40 w-full overflow-y-auto overscroll-contain rounded-xl border border-navy-950/12 bg-white py-1 shadow-lg"
        >
          {OPTIONS.map((o, i) => (
            <li
              key={o.code}
              id={`country-code-${o.code}`}
              role="option"
              aria-selected={i === selected}
              onClick={() => choose(i)}
              onMouseMove={() => setActive(i)}
              className={cn("cursor-pointer px-3 py-1.5 text-sm text-navy-950", i === active && "bg-gold-100", i === selected && "font-semibold")}
            >
              +{o.code}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
