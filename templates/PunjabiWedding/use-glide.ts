"use client";
import { useEffect, useRef, useState } from "react";
import { useAutoScroll } from "@/features/sacred-garden/components/garden/useAutoScroll";

/** For the designs with an opening of their own: once it has opened, the page glides down until the guest touches it. */
export function useGlide(opened: boolean) {
  const root = useRef<HTMLElement | null>(null);
  const [taken, setTaken] = useState(false);
  useEffect(() => { root.current = document.querySelector("main"); }, []);
  useAutoScroll(opened && !taken, root, () => setTaken(true));
}
