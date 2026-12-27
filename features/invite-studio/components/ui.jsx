"use client";
import { WI } from "@/features/invite-studio/lib/routes.mjs";
import { useEffect, useRef } from "react";
import { Navbar } from "@/components/layout/navbar";
import { PLATFORM_NAV_LINKS } from "@/features/platform/nav-links";
import { SITE_NAME } from "@/lib/constants";
import { WHATSAPP_URL } from "@/features/invite-studio/lib/contact";
import { weddingDesignsHref, weddingInvitationsHref } from "@/features/weddings/preview-catalog";
export function WhatsAppLink({ className = "", children = "Let’s connect on WhatsApp" }) {
    return <a className={`contact-whatsapp ${className}`} href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer">
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 2a9.8 9.8 0 0 0-8.4 14.9L2.5 21.5l4.8-1.1A9.8 9.8 0 1 0 12 2Zm0 17.8a8 8 0 0 1-4.1-1.2l-.3-.2-2.8.7.8-2.7-.2-.3A8 8 0 1 1 12 19.8Zm4.4-5.9c-.2-.1-1.3-.6-1.5-.7s-.4-.1-.5.1-.6.7-.7.8-.3.2-.5.1a6.4 6.4 0 0 1-1.9-1.2 7.2 7.2 0 0 1-1.3-1.7c-.1-.2 0-.3.1-.5l.3-.3c.1-.1.2-.2.2-.4s0-.3-.1-.4l-.7-1.6c-.2-.4-.4-.3-.5-.3h-.4c-.2 0-.4.1-.6.3s-.8.8-.8 2 .8 2.2 1 2.5a9.1 9.1 0 0 0 3.5 3.2c.5.2.9.4 1.2.5.5.2 1 .2 1.4.1.4-.1 1.3-.5 1.5-1s.2-.9.1-1-.2-.2-.4-.3Z" /></svg>
      <span>{children}</span>
    </a>;
}
export function ContactBand() {
    return <section className="contact-band" aria-labelledby="contact-band-title">
      <h2 id="contact-band-title">Want a Wedding Invitation Like This?</h2>
      <p>Build it yourself in minutes, free to try — or message EveryMoment on WhatsApp and we’ll set it up for you.</p>
      <div className="contact-band-actions"><a className="primary" href={`${WI}/create`}>Build It Free Yourself</a><WhatsAppLink>Or Let Us Set It Up on WhatsApp</WhatsAppLink></div>
    </section>;
}
export function Segmented({ value, options, onChange, label }) {
    return (<div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (<button type="button" key={o.id} role="radio" aria-checked={value === o.id} className={value === o.id ? "on" : ""} onClick={() => onChange(o.id)}>{o.label}</button>))}
    </div>);
}
export function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
}
/** The wedding pages' own links, in the row under the site menu. */
const WEDDING_LINKS = [
    { href: weddingInvitationsHref, label: "Wedding home" },
    { href: weddingDesignsHref, label: "Designs" },
    { href: `${WI}/cards`, label: "Card templates" },
    { href: `${WI}/reels`, label: "Reels" },
    { href: `${WI}/websites`, label: "Wedding websites" },
    { href: `${WI}/create`, label: "Create my own" },
    { href: `${WI}/faq`, label: "Wedding FAQ" },
    { href: `${WI}/pricing`, label: "Wedding pricing" },
];
export function BrandLogo({ size = 28 }) {
    return (<span className="brand-logo">
      <img className="brand-mark" src="/everymoment-icon.svg" width={size} height={size} alt=""/>
      <span className="brand-wordmark">EveryMoment</span>
    </span>);
}
/**
 * The same main menu as every other EveryMoment page, then a row with the wedding pages.
 * The menu is fixed to the top; .site-chrome keeps studio.css's resets off it and holds its place in the page.
 * The row scrolls away with the page (and sideways on phones).
 */
export function SiteHeader({ active }) {
    const row = useRef(null);
    // On a phone, start with the current page's link in view.
    useEffect(() => {
        const nav = row.current, link = nav?.querySelector("[aria-current]");
        if (link) nav.scrollLeft = link.offsetLeft - (nav.clientWidth - link.offsetWidth) / 2;
    }, [active]);
    return (<>
      <div className="site-chrome font-sans leading-normal">
        <Navbar honoreeName={SITE_NAME} navLinks={PLATFORM_NAV_LINKS} showLogin />
      </div>
      <nav ref={row} className="studio-top wedding-nav" aria-label="Wedding pages">
        {WEDDING_LINKS.map((n) => (<a key={n.href} href={n.href} aria-current={active === n.href ? "page" : undefined}>{n.label}</a>))}
        <WhatsAppLink className="header-whatsapp">WhatsApp</WhatsAppLink>
      </nav>
    </>);
}
const FOOTER_COLUMNS = [
    { title: "Cards", links: [{ href: `${WI}/cards`, label: "Card templates" }, { href: `${WI}/create`, label: "Create my own card" }, { href: `${WI}/cards?event=wedding`, label: "Wedding cards" }] },
    { title: "Video", links: [{ href: `${WI}/reels`, label: "Video reels" }, { href: `${WI}/reels/create`, label: "Make a reel" }] },
    { title: "Help & policies", links: [{ href: `${WI}/faq`, label: "FAQ" }, { href: "/privacy", label: "Privacy policy" }, { href: "/terms", label: "Terms of use" }] },
    { title: "Contact", links: [{ href: "https://everymoment.in/contact", label: "Contact us" }] },
];
export function SiteFooter({ contactBand = true }) {
    return (<>{contactBand && <ContactBand />}<footer className="site-footer">
      <div className="site-footer-inner">
        <div className="site-footer-brand">
          <a href={weddingInvitationsHref} aria-label="EveryMoment Wedding home"><BrandLogo size={30}/></a>
          <p>Wedding cards and video invites for every ceremony, ready to share on WhatsApp.</p>
        </div>
        {FOOTER_COLUMNS.map((col) => (<div key={col.title} className="site-footer-col">
            <h3>{col.title}</h3>
            {col.links.map((l) => (<a key={l.href} href={l.href} {...(l.href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}>{l.label}</a>))}
          </div>))}
      </div>
      <div className="site-footer-bottom">
        <span>© {new Date().getFullYear()} EveryMoment. All rights reserved.</span>
        <span>Made with ♥ for your celebration</span>
      </div>
    </footer></>);
}
export const DRAFT_KEY = "krushna53-invite-draft-v2";
/** Names/date typed anywhere in the studio are reused on the other pages. */
export function readSavedDetails() {
    try {
        const raw = localStorage.getItem(DRAFT_KEY);
        const details = raw ? (JSON.parse(raw).details ?? null) : null;
        // couple photo uploads were removed from cards: never bring an old photo back
        return details ? { ...details, couplePhoto: undefined } : null;
    }
    catch {
        return null;
    }
}
/** Colour-option dots for a design (each dot previews deep / highlight / flower / gold). */
export function ColorwayDots({ colorways, value, onChange, size = "md" }) {
    return (<div className={`cw-dots ${size}`} role="radiogroup" aria-label="Colour options">
      {colorways.map((c, i) => (<button type="button" key={c.name} role="radio" aria-checked={value === i} title={c.name} aria-label={c.name} className={value === i ? "on" : ""} onClick={(e) => { e.preventDefault(); e.stopPropagation(); onChange(i); }}>
          <i style={{ background: `conic-gradient(${c.palette.deep} 0 50%, ${c.palette.flower} 50% 75%, ${c.palette.accent} 75% 88%, ${c.palette.sky} 88%)` }}/>
          {size === "lg" && <span>{c.name}</span>}
        </button>))}
    </div>);
}
