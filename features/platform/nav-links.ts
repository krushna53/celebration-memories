import { WHATSAPP_URL } from "@/features/invite-studio/lib/contact";
import { WI } from "@/features/invite-studio/lib/routes.mjs";
import { otherDesignsHref, weddingDesignsHref, weddingInvitationsHref } from "@/features/weddings/preview-catalog";

/**
 * Shared nav for every platform-level (non-event) page — Pricing,
 * Roles, Template submission, Contact, Privacy, and
 * the Visitor Guide. These pages have no #hero/#details/... sections,
 * so they must never fall back to Navbar's default event-page anchors
 * (see components/layout/navbar.tsx's NAV_LINKS) — that mismatch used
 * to leave every platform page's header pointing at anchors that don't
 * exist on it.
 */
export const PLATFORM_NAV_LINKS = [
  // the EveryMoment Wedding pages: a list under "Weddings" (on hover), not a second row of links
  {
    label: "Weddings",
    href: weddingInvitationsHref,
    isNew: true,
    children: [
      { label: "Wedding home", href: weddingInvitationsHref },
      { label: "Designs", href: weddingDesignsHref },
      { label: "Card templates", href: `${WI}/cards` },
      { label: "Reels", href: `${WI}/reels` },
      { label: "AI 3D reels", href: "/ai-wedding-reels" },
      { label: "Wedding websites", href: `${WI}/websites` },
      { label: "Create my own", href: `${WI}/create` },
      { label: "Wedding FAQ", href: `${WI}/faq` },
      { label: "Wedding pricing", href: `${WI}/pricing` },
      // was on the right of the old second row; opens WhatsApp in a new tab
      { label: "WhatsApp us", href: WHATSAPP_URL },
    ],
  },
  { label: "Birthdays & Events", href: otherDesignsHref },
  { label: "Corporate Events", href: "/corporate" },
  { label: "Email Campaigns", href: "/email-campaigns", isNew: true },
  {
    label: "Free Tools",
    href: "/ai-invitation-image",
    children: [
      { label: "AI Invitation Maker", href: "/ai-invitation-image" },
      { label: "RSVP Form Builder", href: "/forms/new" },
    ],
  },
  { label: "Find Vendors", href: "/discover" },
  { label: "Pricing", href: "/pricing" },
  // Submit a Template, Who Can Do What and Contact are in the footer.
] as const;
