"use client";

import Image, { type ImageProps } from "next/image";
import { useState, type ReactNode } from "react";

export function WeddingImage({ fallback, alt, ...image }: ImageProps & { fallback: ReactNode }) {
  const [failedSource, setFailedSource] = useState<ImageProps["src"]>();
  if (failedSource === image.src) return fallback;
  return <Image {...image} alt={alt} onError={() => setFailedSource(image.src)} />;
}
