"use client";
import { OpeningIntro } from "@/templates/PunjabiWedding/opening-intro";

/**
 * The ready opening a couple chose in place of their design's own (lib/openings.js), over the page until it is opened.
 * It brings the music and its button with it. c: buildInvitation()'s content.
 * @param {{ c: any, music?: string, autoOpen?: boolean, scrollAfter?: boolean, autoPreview?: boolean, onDone?: () => void }} props
 */
export default function ChosenOpening({ c, music = c.music, autoOpen = false, scrollAfter = false, autoPreview = false, onDone }) {
  return <OpeningIntro mode={c.opening} words={c.openingWords} title={`${c.couple.first} & ${c.couple.second}`} seal={c.monogram}
    musicUrl={music || null} autoOpen={autoOpen} scrollAfter={scrollAfter} autoPreview={autoPreview} onDone={onDone} />;
}
