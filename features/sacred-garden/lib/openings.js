import { PALACE_3D_OPENING, weddingCurtainFilms, weddingEnvelopeFilms } from "@/features/client-access/wedding-fields";

/**
 * How the maker's websites can open: the wedding editor's openings (templates/PunjabiWedding/opening-intro.tsx) in
 * place of the design's own. Kept in the form's `openingFilm` field; "" = the design's own (Sacred Garden's envelope or
 * the couple's video, Royal Elephant's folded card, Curtain Card's curtains). The 3D palace is sold only as its own design.
 */
const group = (name, films) => films.map(([value, label]) => [value, label, name]);

/** [value, label, group?] */
export const OPENING_CHOICES = [
  ["", "This design's own opening"],
  ...group("Curtain films", [["curtain", "Silk curtain and envelope film"], ...weddingCurtainFilms.filter(([id]) => id !== PALACE_3D_OPENING)]),
  ...group("Envelopes", [["envelope", "Wax-sealed envelope"], ["ribbon", "Ribbon-tied envelope"], ...weddingEnvelopeFilms]),
  ["none", "Go straight to the invitation"],
];

/** The chosen opening; "" for the design's own (and anything unknown). */
export const chosenOpening = (form) => (OPENING_CHOICES.some(([value]) => value === form.openingFilm) ? form.openingFilm : "");

/** Openings drawn by the page, which have words of their own; the films only have their button. */
export const DRAWN = ["envelope", "ribbon"];
export const WITH_BUTTON = OPENING_CHOICES.map(([value]) => value).filter((value) => value && value !== "none" && !DRAWN.includes(value));
