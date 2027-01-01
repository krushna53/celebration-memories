import type { LucideIcon } from "lucide-react";
import {
  BadgeCheck,
  Building2,
  ClipboardList,
  CalendarCheck,
  Image as ImageIcon,
  LayoutDashboard,
  Settings,
  Clock,
  CalendarClock,
  Users,
  UserCog,
  UsersRound,
  Palette,
  HelpCircle,
  ImagePlus,
  Gift,
  Inbox,
  Sparkles,
  PenTool,
  QrCode,
  Wallet,
  Globe,
  Film,
  BookHeart,
  Clapperboard,
  FileClock,
  CreditCard,
  Ticket,
  Tags,
  MessageSquareHeart,
  ListChecks,
  Gamepad2,
  Store,
  HardDrive,
  Gauge,
  Server,
  Landmark,
  ShieldCheck,
  ReceiptText,
  UserRoundCog,
  History,
  Trash2,
  RotateCcw,
  LayoutPanelTop,
  Video,
  Wand2,
  UserRoundPlus,
  ClipboardCheck,
  ScanFace,
  LogIn,
  Mail,
  MessageCircle,
  MessagesSquare,
  Megaphone,
} from "lucide-react";
import type { EventSegment } from "@/lib/event-segment";

/*
 * Plain shared module (no "use client") on purpose: the admin layout is
 * a Server Component and reads ADMIN_NAV to filter by role and build the
 * tour steps. Exporting this array from the "use client" nav component
 * instead handed the server a client-reference proxy rather than the
 * array, and `ADMIN_NAV.filter` crashed every admin page.
 */

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  group: NavGroup;
}

export type NavGroup = "Event" | "Guests" | "Create" | "Payments" | "Account" | "Platform";

/**
 * Every admin destination, in the order the desktop strip shows them.
 * `group` drives the mobile "More" sheet's sections. Which items a
 * given admin actually sees is decided server-side
 * (app/admin/(dashboard)/layout.tsx filters by isPathAllowedForRole and
 * passes `allowedHrefs`) — this list is presentation only.
 */
export const ADMIN_NAV: readonly NavItem[] = [
  { href: "/admin/privacy", label: "Privacy", icon: Settings, group: "Event" },
  { href: "/admin/public-event-links", label: "Public Event Links", icon: Globe, group: "Platform" },
  { href: "/admin/support-access", label: "Support Access", icon: HelpCircle, group: "Platform" },
  { href: "/admin", label: "Overview", icon: LayoutDashboard, group: "Event" },
  { href: "/admin/events", label: "All Events", icon: Building2, group: "Event" },
  { href: "/admin/consultations", label: "Consultations", icon: Video, group: "Platform" },
  { href: "/admin/people", label: "People", icon: UsersRound, group: "Platform" },
  { href: "/admin/members", label: "Members", icon: UserCog, group: "Platform" },
  { href: "/admin/platform-admins", label: "Platform Admins", icon: ShieldCheck, group: "Platform" },
  { href: "/admin/event-accounts", label: "Event Accounts", icon: UsersRound, group: "Platform" },
  { href: "/admin/companies", label: "Business Accounts", icon: Building2, group: "Platform" },
  { href: "/admin/logins", label: "Login Activity", icon: LogIn, group: "Platform" },
  { href: "/admin/event-settings", label: "Event Settings", icon: Settings, group: "Event" },
  { href: "/admin/team", label: "Team", icon: UsersRound, group: "Event" },
  { href: "/admin/templates", label: "Templates", icon: Palette, group: "Event" },
  { href: "/admin/template-submissions", label: "Template Submissions", icon: PenTool, group: "Platform" },
  { href: "/admin/invitees", label: "Invitees", icon: Users, group: "Guests" },
  { href: "/admin/rsvp-form", label: "RSVP Form", icon: ClipboardList, group: "Guests" },
  { href: "/admin/rsvps", label: "RSVPs", icon: CalendarCheck, group: "Guests" },
  { href: "/admin/event-whatsapp", label: "WhatsApp", icon: MessageCircle, group: "Guests" },
  { href: "/admin/gallery", label: "Gallery", icon: ImageIcon, group: "Event" },
  { href: "/admin/timeline", label: "Timeline", icon: Clock, group: "Event" },
  { href: "/admin/event-day", label: "Event Day", icon: CalendarClock, group: "Event" },
  { href: "/admin/session-attendees", label: "Session Attendees", icon: ClipboardCheck, group: "Guests" },
  { href: "/admin/memories", label: "Memories", icon: ImageIcon, group: "Guests" },
  { href: "/admin/media-library", label: "Media Library", icon: LayoutPanelTop, group: "Guests" },
  { href: "/admin/planner", label: "Planner", icon: ListChecks, group: "Event" },
  { href: "/admin/games", label: "Games", icon: Gamepad2, group: "Event" },
  { href: "/admin/marketplace", label: "Marketplace", icon: Store, group: "Platform" },
  { href: "/admin/storage", label: "Storage", icon: HardDrive, group: "Platform" },
  { href: "/admin/usage", label: "Usage", icon: Gauge, group: "Platform" },
  { href: "/admin/platform-usage", label: "Platform Utilization", icon: Server, group: "Platform" },
  { href: "/admin/share-image", label: "Share Image", icon: ImagePlus, group: "Create" },
  { href: "/admin/ai-image", label: "AI Image", icon: Sparkles, group: "Create" },
  { href: "/admin/ai-video", label: "AI Video", icon: Wand2, group: "Create" },
  { href: "/admin/slideshow", label: "Slideshow Video", icon: Film, group: "Create" },
  { href: "/admin/reels", label: "Guest Reels", icon: ScanFace, group: "Create" },
  { href: "/admin/timeline-movie", label: "AI Timeline Movie", icon: Wand2, group: "Create" },
  { href: "/admin/life-story", label: "Life Story", icon: BookHeart, group: "Create" },
  { href: "/admin/video-editor", label: "Video Editor", icon: Clapperboard, group: "Create" },
  { href: "/admin/domain-search", label: "Domain Search", icon: Globe, group: "Create" },
  { href: "/admin/mailer", label: "Event Mailer", icon: Mail, group: "Create" },
  { href: "/admin/payment-settings-request", label: "My Payment Method", icon: Landmark, group: "Payments" },
  { href: "/admin/payment-settings-review", label: "Payment Approvals", icon: ShieldCheck, group: "Payments" },
  { href: "/admin/rsvp-payments", label: "RSVP Payments", icon: ReceiptText, group: "Payments" },
  { href: "/admin/session-organizers", label: "Session Organizers", icon: UserRoundCog, group: "Guests" },
  { href: "/admin/organizers", label: "Organizers", icon: UserRoundPlus, group: "Guests" },
  { href: "/admin/my-sessions", label: "My Sessions", icon: CalendarClock, group: "Guests" },
  { href: "/admin/backups", label: "Backups", icon: History, group: "Account" },
  { href: "/admin/recycle-bin", label: "Recycle Bin", icon: RotateCcw, group: "Account" },
  { href: "/admin/delete-account", label: "Delete Account", icon: Trash2, group: "Account" },
  { href: "/admin/branding", label: "Branding", icon: BadgeCheck, group: "Account" },
  { href: "/admin/referrals", label: "Referrals", icon: Gift, group: "Account" },
  { href: "/admin/inquiries", label: "Inquiries", icon: Inbox, group: "Platform" },
  { href: "/admin/payment-settings", label: "Payment Settings", icon: QrCode, group: "Payments" },
  { href: "/admin/payments", label: "Payments", icon: Wallet, group: "Payments" },
  { href: "/admin/checkin", label: "Check-In", icon: CalendarCheck, group: "Guests" },
  { href: "/admin/drafts", label: "Drafts", icon: FileClock, group: "Platform" },
  { href: "/admin/editing", label: "Editing Windows", icon: CalendarClock, group: "Platform" },
  { href: "/admin/mailer-plans", label: "Mailer Plans", icon: Mail, group: "Platform" },
  { href: "/admin/billing", label: "Billing", icon: CreditCard, group: "Payments" },
  { href: "/admin/pricing-settings", label: "Pricing Settings", icon: Tags, group: "Platform" },
  { href: "/admin/platform-video", label: "Feature Video", icon: Video, group: "Platform" },
  { href: "/admin/marketing", label: "AI Marketing Manager", icon: Megaphone, group: "Platform" },
  { href: "/admin/whatsapp", label: "WhatsApp API", icon: MessagesSquare, group: "Platform" },
  { href: "/admin/testimonials", label: "Testimonials", icon: MessageSquareHeart, group: "Platform" },
  { href: "/admin/promo-codes", label: "Promo Codes", icon: Ticket, group: "Payments" },
  { href: "/admin/concierge-inquiries", label: "Concierge Leads", icon: Inbox, group: "Platform" },
  { href: "/admin/help", label: "Help", icon: HelpCircle, group: "Account" },
];

export const GROUP_ORDER: NavGroup[] = ["Event", "Guests", "Create", "Payments", "Account", "Platform"];

export const GROUP_LABELS: Record<NavGroup, string> = {
  Event: "Your Event",
  Guests: "Guests & Memories",
  Create: "Create & Share",
  Payments: "Payments",
  Account: "Account & Help",
  Platform: "Platform",
};

/**
 * Corporate wording for the nav (lib/event-segment.ts) — applied only
 * when the event being managed is corporate; family/none keeps the
 * labels above unchanged. Hrefs, roles and grouping never change.
 */
export const CORPORATE_NAV_LABELS: Readonly<Record<string, string>> = {
  "/admin/invitees": "Attendees",
  "/admin/memories": "Event Wall",
  "/admin/timeline": "Our Journey",
  "/admin/reels": "Attendee Reels",
};

export const CORPORATE_GROUP_LABELS: Readonly<Partial<Record<NavGroup, string>>> = {
  Guests: "Attendees & Event Wall",
};

export function navLabelsForSegment(segment: EventSegment): {
  itemLabels: Readonly<Record<string, string>>;
  groupLabels: Readonly<Record<NavGroup, string>>;
} {
  if (segment !== "corporate") return { itemLabels: {}, groupLabels: GROUP_LABELS };
  return { itemLabels: CORPORATE_NAV_LABELS, groupLabels: { ...GROUP_LABELS, ...CORPORATE_GROUP_LABELS } };
}

