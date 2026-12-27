"use client";

import { createContext, useContext, type ReactNode } from "react";

type Words = { eyebrow?: string; title?: string; intro?: string };

/** Lets a wedding website put the couple's own words over the RSVP section it shows (lib/page-parts.js). */
const RsvpWords = createContext<Words>({});
export const RsvpWordsProvider = RsvpWords.Provider;

/** One piece of the RSVP section's text: the couple's own, else `children`. */
export function RsvpWord({ name, children }: { name: keyof Words; children: ReactNode }) {
  return <>{useContext(RsvpWords)[name] ?? children}</>;
}
