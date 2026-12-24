"use client";
import { createContext, useContext } from "react";
import { SG_ART } from "./assets";

/** The page's artwork: SG_ART, with the pictures a couple put in its place (c.art). */
const ArtContext = createContext(SG_ART);
export const ArtProvider = ArtContext.Provider;
export const useArt = () => useContext(ArtContext);
