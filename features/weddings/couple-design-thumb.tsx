"use client";

import { useEffect, useState } from "react";
import DesignThumb, { THUMBS } from "@/components/DesignThumb/DesignThumb";
import { readStoredWeddingDraft } from "@/features/wedding-preview/draft-storage";
import { coupleThumbDetails, type CoupleThumbDetails } from "./thumb-details";

/**
 * A design card's picture. Regional designs show `sample` (the couple inside that design), or the visitor's own
 * names, date and city once they typed them in the editor.
 */
export function CoupleDesignThumb({ slug, src, sample }: { slug: string; src: string; sample: CoupleThumbDetails }) {
  const [own, setOwn] = useState<CoupleThumbDetails>({});
  useEffect(() => {
    if (slug in THUMBS) setOwn(coupleThumbDetails(readStoredWeddingDraft()?.draft.fields));
  }, [slug]);
  return <DesignThumb slug={slug} src={src} alt="" {...sample} {...own} />;
}
