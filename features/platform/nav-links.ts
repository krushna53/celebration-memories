import { otherDesignsHref, weddingInvitationsHref } from "@/features/weddings/preview-catalog";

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
  // the EveryMoment Wedding home page
  { label: "Weddings", href: weddingInvitationsHref, isNew: true },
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
