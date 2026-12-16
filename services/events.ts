import "server-only";
import { canViewEvent } from "@/services/event-access";
import { randomBytes } from "node:crypto";

import { supabaseAdmin } from "@/lib/supabase/admin";
import { rememberEventRow } from "@/services/event-row";
import { isReservedSlug, isValidSlug, RESERVED_SLUG_MESSAGE } from "@/lib/slug";
import { EVENT_SLUG } from "@/lib/constants";
import type { SectionConfigItem } from "@/lib/section-registry";
import type { EventRecord, ThemeOverrides } from "@/types/event";
import { sanitizeThemeOverrides } from "@/lib/template-theme-vars";
import { sanitizeGalleryChapterTitles } from "@/features/gallery/gallery-data";

export interface EventRow {
  id: string;
  slug: string;
  category: EventRecord["category"];
  occasion: string | null;
  honoree_name: string;
  event_title: string;
  hosted_by: string;
  venue_name: string | null;
  venue_address: string | null;
  maps_url: string | null;
  maps_embed_url: string | null;
  parking_info: string | null;
  start_at: string;
  end_at: string;
  dress_code: string | null;
  hero_video_url: string | null;
  timezone: string;
  visibility: "public" | "private";
  short_description: string | null;
  occasion_date: string | null;
  template_slug: string | null;
  invite_message_template: string | null;
  public_rsvp_enabled: boolean;
  public_memories_enabled: boolean;
  hide_platform_branding: boolean;
  share_image_path: string | null;
  share_video_path: string | null;
  highlight_reel_path: string | null;
  section_config: SectionConfigItem[] | null;
  ai_image_generation_limit: number;
  ai_video_generation_limit: number;
  ai_css_generation_limit: number;
  slideshow_video_generation_limit: number;
  video_editor_generation_limit: number;
  timeline_movie_generation_limit: number;
  additional_notes: string | null;
  wish_message: string | null;
  custom_css: string | null;
  wizard_goals: string[] | null;
  has_end_time: boolean | null;
  theme_overrides: ThemeOverrides | null;
  design_config: Record<string, string> | null;
  gallery_chapter_titles: Record<string, string> | null;
  event_day_mode: "off" | "public" | "private";
  event_day_share_token: string | null;
  menu_style: "buffet" | "a_la_carte";
  ai_avatar_enabled: boolean;
  ai_avatar_daily_message_limit: number;
  guest_reminder_enabled: boolean;
  guest_reminder_delay_minutes: number;
  share_memory_nudge_enabled: boolean;
  share_memory_nudge_days_before: number;
  storage_quota_gb: number;
  date_poll_open: boolean | null;
  engagement_notifications_enabled: boolean;
  is_paid_event: boolean;
  rsvp_regular_price: number | null;
  rsvp_early_bird_price: number | null;
  rsvp_early_bird_deadline: string | null;
  rsvp_currency: string;
  live_stream_enabled: boolean;
  live_stream_url: string | null;
  page_status: "published" | "unpublished";
  created_at: string;
  updated_at: string;
}

export function mapEvent(row: EventRow): EventRecord {
  return {
    id: row.id,
    slug: row.slug,
    category: row.category,
    occasion: row.occasion,
    honoreeName: row.honoree_name,
    eventTitle: row.event_title,
    hostedBy: row.hosted_by,
    venueName: row.venue_name,
    venueAddress: row.venue_address,
    mapsUrl: row.maps_url,
    mapsEmbedUrl: row.maps_embed_url,
    parkingInfo: row.parking_info,
    startAt: row.start_at,
    endAt: row.end_at,
    dressCode: row.dress_code,
    heroVideoUrl: row.hero_video_url,
    timezone: row.timezone || "Asia/Kolkata",
    visibility: row.visibility,
    shortDescription: row.short_description,
    occasionDate: row.occasion_date,
    templateSlug: row.template_slug ?? "royal-gold",
    inviteMessageTemplate: row.invite_message_template,
    publicRsvpEnabled: row.public_rsvp_enabled ?? false,
    publicMemoriesEnabled: row.public_memories_enabled ?? false,
    hidePlatformBranding: row.hide_platform_branding ?? false,
    shareImagePath: row.share_image_path,
    shareVideoPath: row.share_video_path,
    highlightReelPath: row.highlight_reel_path,
    sectionConfig: row.section_config,
    aiImageGenerationLimit: row.ai_image_generation_limit ?? 5,
    aiVideoGenerationLimit: row.ai_video_generation_limit ?? 2,
    aiCssGenerationLimit: row.ai_css_generation_limit ?? 20,
    slideshowVideoGenerationLimit: row.slideshow_video_generation_limit ?? 3,
    videoEditorGenerationLimit: row.video_editor_generation_limit ?? 3,
    timelineMovieGenerationLimit: row.timeline_movie_generation_limit ?? 2,
    additionalNotes: row.additional_notes,
    wishMessage: row.wish_message,
    customCss: row.custom_css,
    wizardGoals: row.wizard_goals,
    hasEndTime: row.has_end_time ?? true,
    themeOverrides: row.theme_overrides ?? null,
    designConfig: row.design_config ?? null,
    galleryChapterTitles: row.gallery_chapter_titles ?? null,
    eventDayMode: row.event_day_mode ?? "off",
    eventDayShareToken: row.event_day_share_token,
    menuStyle: row.menu_style ?? "buffet",
    aiAvatarEnabled: row.ai_avatar_enabled ?? false,
    aiAvatarDailyMessageLimit: row.ai_avatar_daily_message_limit ?? 150,
    guestReminderEnabled: row.guest_reminder_enabled ?? true,
    guestReminderDelayMinutes: row.guest_reminder_delay_minutes ?? 60,
    shareMemoryNudgeEnabled: row.share_memory_nudge_enabled ?? true,
    shareMemoryNudgeDaysBefore: row.share_memory_nudge_days_before ?? 3,
    storageQuotaGb: row.storage_quota_gb ?? 5,
    datePollOpen: row.date_poll_open ?? false,
    engagementNotificationsEnabled: row.engagement_notifications_enabled ?? true,
    isPaidEvent: row.is_paid_event ?? false,
    rsvpRegularPrice: row.rsvp_regular_price,
    rsvpEarlyBirdPrice: row.rsvp_early_bird_price,
    rsvpEarlyBirdDeadline: row.rsvp_early_bird_deadline,
    rsvpCurrency: row.rsvp_currency || "INR",
    liveStreamEnabled: row.live_stream_enabled ?? false,
    liveStreamUrl: row.live_stream_url,
    pageStatus: row.page_status ?? "published",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Used by resolveAdminEvent() for client-role admins scoped to one specific event (admins.event_id) — see services/event-drafts.ts and lib/admin-event.ts. */
export async function getEventById(id: string): Promise<EventRecord | null> {
  const { data, error } = await supabaseAdmin()
    .from("events")
    .select("*")
    .eq("id", id)
    .maybeSingle<EventRow>();

  if (error) {
    throw new Error(`Failed to look up event: ${error.message}`);
  }
  return data ? mapEvent(data) : null;
}

/** `remember`: keep the row for the rest of this page render (see services/event-row.ts) — public event pages only. */
export async function getEventBySlug(slug: string, options: { remember?: boolean } = {}): Promise<EventRecord | null> {
  const { data, error } = await supabaseAdmin()
    .from("events")
    .select("*")
    .eq("slug", slug)
    .maybeSingle<EventRow>();

  if (error) {
    throw new Error(`Failed to look up event: ${error.message}`);
  }
  if (data && options.remember) rememberEventRow(data);
  return data && await canViewEvent(data.id) ? mapEvent(data) : null;
}

/**
 * Events opted into the public /events directory, newest-starting first.
 * Private events are never returned here — they're still reachable by
 * anyone with the direct /events/[slug] link, same as an invite link.
 */
export async function listPublicEvents(): Promise<EventRecord[]> {
  const { data, error } = await supabaseAdmin()
    .from("events")
    .select("*")
    .eq("visibility", "public")
    .eq("viewing_access", "public")
    .eq("status", "active")
    .eq("page_status", "published")
    .order("start_at", { ascending: true });

  if (error) throw new Error(`Failed to list public events: ${error.message}`);
  return (data as EventRow[]).map(mapEvent);
}

export interface EventSummary {
  id: string;
  slug: string;
  honoreeName: string;
  eventTitle: string;
  category: EventRecord["category"];
  visibility: "public" | "private";
  createdAt: string;
  /** events.owner_user_id — the customer account that owns this event, if any. */
  ownerUserId: string | null;
}

/**
 * Every live (status = 'active') event, newest first — powers the
 * owner-only "All Events" admin page (app/admin/(dashboard)/events),
 * which is how the owner reaches any client's dashboard (see
 * lib/admin-event.ts's resolveAdminEvent and
 * lib/admin-active-event.ts). Drafts (status = 'draft', still mid
 * wizard, unpaid) intentionally excluded — they already have their own
 * view at /admin/drafts (see listDraftEvents in services/event-drafts.ts).
 */
export async function listAllActiveEvents(): Promise<EventSummary[]> {
  const { data, error } = await supabaseAdmin()
    .from("events")
    .select("id, slug, honoree_name, event_title, category, visibility, created_at, owner_user_id")
    .eq("status", "active")
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Failed to list events: ${error.message}`);
  return (
    data as {
      id: string;
      slug: string;
      honoree_name: string;
      event_title: string;
      category: EventRecord["category"];
      visibility: "public" | "private";
      created_at: string;
      owner_user_id: string | null;
    }[]
  ).map((row) => ({
    id: row.id,
    slug: row.slug,
    honoreeName: row.honoree_name,
    eventTitle: row.event_title,
    category: row.category,
    visibility: row.visibility,
    createdAt: row.created_at,
    ownerUserId: row.owner_user_id,
  }));
}

function slugSuffix(): string {
  return randomBytes(4).toString("hex");
}

/**
 * Owner-initiated event creation (features/admin/events/actions.ts) —
 * for a client the owner is onboarding directly (e.g. over phone/email)
 * rather than through the self-serve /start wizard. Goes straight to
 * status='active' (no draft/payment step — the owner is vouching for
 * this client), with the same placeholder content the wizard's
 * createDraftEvent uses, so the owner lands on a normal Event Settings
 * page and fills in real details immediately after creating it.
 */
export async function createOwnerEvent(): Promise<{ id: string; slug: string }> {
  const slug = `event-${slugSuffix()}`;
  const now = new Date();
  const startAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const endAt = new Date(startAt.getTime() + 4 * 60 * 60 * 1000);

  const { data, error } = await supabaseAdmin()
    .from("events")
    .insert({
      slug,
      status: "active",
      category: "birthday",
      honoree_name: "New Event",
      event_title: "My Celebration",
      hosted_by: "",
      start_at: startAt.toISOString(),
      end_at: endAt.toISOString(),
      template_slug: "royal-gold",
    })
    .select("id, slug")
    .single<{ id: string; slug: string }>();

  if (error || !data) throw new Error(`Failed to create event: ${error?.message}`);
  return data;
}

export interface EventUpdateInput {
  /**
   * Changing this changes the event's public URL — every already-shared
   * /events/{slug} or /events/{slug}/rsvp link breaks. Validated and
   * uniqueness-checked in updateEvent below; never set automatically —
   * see lib/slug.ts's buildEventSlugSuggestion, which only ever
   * populates a form field for the admin to review before saving.
   */
  slug?: string;
  category?: EventRecord["category"];
  occasion?: string | null;
  honoreeName?: string;
  eventTitle?: string;
  hostedBy?: string;
  venueName?: string | null;
  venueAddress?: string | null;
  mapsUrl?: string | null;
  mapsEmbedUrl?: string | null;
  parkingInfo?: string | null;
  startAt?: string;
  endAt?: string;
  dressCode?: string | null;
  timezone?: string;
  visibility?: "public" | "private";
  shortDescription?: string | null;
  occasionDate?: string | null;
  templateSlug?: string;
  inviteMessageTemplate?: string | null;
  publicRsvpEnabled?: boolean;
  publicMemoriesEnabled?: boolean;
  shareImagePath?: string | null;
  shareVideoPath?: string | null;
  highlightReelPath?: string | null;
  sectionConfig?: SectionConfigItem[] | null;
  additionalNotes?: string | null;
  wishMessage?: string | null;
  customCss?: string | null;
  wizardGoals?: string[] | null;
  hasEndTime?: boolean;
  themeOverrides?: ThemeOverrides | null;
  designConfig?: Record<string, string> | null;
  galleryChapterTitles?: Record<string, string> | null;
  /**
   * Per-event AI generation caps. Not currently owner-only-editable
   * from any admin UI — the one real setter today is
   * features/pricing/actions.ts's beginDraftWithPlanAction, which sets
   * these once at draft creation based on the pricing tier chosen on
   * /pricing, so a plan's "AI credits" claim is an enforced number
   * rather than marketing copy. See services/ai-image-generations.ts /
   * ai-css-generations.ts / slideshow-video-generations.ts for where
   * the limit is actually checked against usage.
   */
  aiImageGenerationLimit?: number;
  aiVideoGenerationLimit?: number;
  aiCssGenerationLimit?: number;
  slideshowVideoGenerationLimit?: number;
  videoEditorGenerationLimit?: number;
  timelineMovieGenerationLimit?: number;
  eventDayMode?: "off" | "public" | "private";
  eventDayShareToken?: string | null;
  menuStyle?: "buffet" | "a_la_carte";
  aiAvatarEnabled?: boolean;
  aiAvatarDailyMessageLimit?: number;
  guestReminderEnabled?: boolean;
  guestReminderDelayMinutes?: number;
  shareMemoryNudgeEnabled?: boolean;
  shareMemoryNudgeDaysBefore?: number;
  storageQuotaGb?: number;
  engagementNotificationsEnabled?: boolean;
  isPaidEvent?: boolean;
  rsvpRegularPrice?: number | null;
  rsvpEarlyBirdPrice?: number | null;
  rsvpEarlyBirdDeadline?: string | null;
  rsvpCurrency?: string;
  liveStreamEnabled?: boolean;
  liveStreamUrl?: string | null;
  pageStatus?: "published" | "unpublished";
}

/** Admin-facing update for the event settings form. */
export async function updateEvent(id: string, input: EventUpdateInput): Promise<void> {
  const patch: Record<string, unknown> = {};

  if (input.slug !== undefined) {
    const slug = input.slug.trim().toLowerCase();
    if (isReservedSlug(slug)) throw new Error(RESERVED_SLUG_MESSAGE);
    if (!isValidSlug(slug)) {
      throw new Error(
        "URL slug must be 3-80 characters: lowercase letters, numbers, and hyphens only (no leading, trailing, or double hyphens).",
      );
    }

    // The flagship event is looked up by its hardcoded slug (EVENT_SLUG)
    // in a few places that need "the one original production event"
    // rather than a specific caller's eventId — the owner dashboard's
    // fallback (lib/admin-event.ts, services/admin-users.ts) and the
    // media export route. Changing that event's slug out from under
    // those would silently break owner access rather than just this
    // event's public link, so it's blocked here rather than left as a
    // trap. Every other (client-created) event has no such constraint.
    const { data: currentRow } = await supabaseAdmin()
      .from("events")
      .select("slug")
      .eq("id", id)
      .maybeSingle<{ slug: string }>();
    if (currentRow?.slug === EVENT_SLUG && slug !== EVENT_SLUG) {
      throw new Error(
        "This is the flagship event's address and can't be changed here — some parts of the platform still look it up by its original URL. Contact a developer if this needs to change.",
      );
    }

    // Case-insensitively unique across every other event — checked here
    // rather than relying solely on the DB's unique index so the admin
    // gets a clear message instead of a raw constraint-violation error;
    // the DB constraint (events_slug_key) remains the real backstop
    // against a race between this check and the insert below.
    const { data: existing } = await supabaseAdmin()
      .from("events")
      .select("id")
      .eq("slug", slug)
      .neq("id", id)
      .maybeSingle<{ id: string }>();
    if (existing) {
      throw new Error(`"${slug}" is already used by another event — try a different one.`);
    }
    patch.slug = slug;
  }

  if (input.category !== undefined) patch.category = input.category;
  if (input.occasion !== undefined) patch.occasion = input.occasion;
  if (input.honoreeName !== undefined) patch.honoree_name = input.honoreeName;
  if (input.eventTitle !== undefined) patch.event_title = input.eventTitle;
  if (input.hostedBy !== undefined) patch.hosted_by = input.hostedBy;
  if (input.venueName !== undefined) patch.venue_name = input.venueName;
  if (input.venueAddress !== undefined) patch.venue_address = input.venueAddress;
  if (input.mapsUrl !== undefined) patch.maps_url = input.mapsUrl;
  if (input.mapsEmbedUrl !== undefined) patch.maps_embed_url = input.mapsEmbedUrl;
  if (input.parkingInfo !== undefined) patch.parking_info = input.parkingInfo;
  if (input.startAt !== undefined) patch.start_at = input.startAt;
  if (input.endAt !== undefined) patch.end_at = input.endAt;
  if (input.dressCode !== undefined) patch.dress_code = input.dressCode;
  if (input.timezone !== undefined) patch.timezone = input.timezone;
  if (input.visibility !== undefined) patch.visibility = input.visibility;
  if (input.shortDescription !== undefined) patch.short_description = input.shortDescription;
  if (input.occasionDate !== undefined) patch.occasion_date = input.occasionDate;
  if (input.templateSlug !== undefined) patch.template_slug = input.templateSlug;
  if (input.inviteMessageTemplate !== undefined)
    patch.invite_message_template = input.inviteMessageTemplate;
  if (input.publicRsvpEnabled !== undefined) patch.public_rsvp_enabled = input.publicRsvpEnabled;
  if (input.publicMemoriesEnabled !== undefined)
    patch.public_memories_enabled = input.publicMemoriesEnabled;
  if (input.shareImagePath !== undefined) patch.share_image_path = input.shareImagePath;
  if (input.shareVideoPath !== undefined) patch.share_video_path = input.shareVideoPath;
  if (input.highlightReelPath !== undefined) patch.highlight_reel_path = input.highlightReelPath;
  if (input.sectionConfig !== undefined) patch.section_config = input.sectionConfig;
  if (input.additionalNotes !== undefined) patch.additional_notes = input.additionalNotes;
  if (input.wishMessage !== undefined) patch.wish_message = input.wishMessage;
  if (input.customCss !== undefined) patch.custom_css = input.customCss;
  if (input.wizardGoals !== undefined) patch.wizard_goals = input.wizardGoals;
  if (input.hasEndTime !== undefined) patch.has_end_time = input.hasEndTime;
  if (input.themeOverrides !== undefined) patch.theme_overrides = sanitizeThemeOverrides(input.themeOverrides);
  if (input.designConfig !== undefined) patch.design_config = input.designConfig;
  if (input.galleryChapterTitles !== undefined)
    patch.gallery_chapter_titles = sanitizeGalleryChapterTitles(input.galleryChapterTitles);
  if (input.aiImageGenerationLimit !== undefined) patch.ai_image_generation_limit = input.aiImageGenerationLimit;
  if (input.aiVideoGenerationLimit !== undefined) patch.ai_video_generation_limit = input.aiVideoGenerationLimit;
  if (input.aiCssGenerationLimit !== undefined) patch.ai_css_generation_limit = input.aiCssGenerationLimit;
  if (input.slideshowVideoGenerationLimit !== undefined)
    patch.slideshow_video_generation_limit = input.slideshowVideoGenerationLimit;
  if (input.videoEditorGenerationLimit !== undefined)
    patch.video_editor_generation_limit = input.videoEditorGenerationLimit;
  if (input.timelineMovieGenerationLimit !== undefined)
    patch.timeline_movie_generation_limit = input.timelineMovieGenerationLimit;
  if (input.eventDayMode !== undefined) patch.event_day_mode = input.eventDayMode;
  if (input.eventDayShareToken !== undefined) patch.event_day_share_token = input.eventDayShareToken;
  if (input.menuStyle !== undefined) patch.menu_style = input.menuStyle;
  if (input.aiAvatarEnabled !== undefined) patch.ai_avatar_enabled = input.aiAvatarEnabled;
  if (input.aiAvatarDailyMessageLimit !== undefined)
    patch.ai_avatar_daily_message_limit = input.aiAvatarDailyMessageLimit;
  if (input.guestReminderEnabled !== undefined) patch.guest_reminder_enabled = input.guestReminderEnabled;
  if (input.guestReminderDelayMinutes !== undefined)
    patch.guest_reminder_delay_minutes = input.guestReminderDelayMinutes;
  if (input.shareMemoryNudgeEnabled !== undefined) patch.share_memory_nudge_enabled = input.shareMemoryNudgeEnabled;
  if (input.shareMemoryNudgeDaysBefore !== undefined)
    patch.share_memory_nudge_days_before = input.shareMemoryNudgeDaysBefore;
  if (input.storageQuotaGb !== undefined) patch.storage_quota_gb = input.storageQuotaGb;
  if (input.engagementNotificationsEnabled !== undefined)
    patch.engagement_notifications_enabled = input.engagementNotificationsEnabled;
  if (input.isPaidEvent !== undefined) patch.is_paid_event = input.isPaidEvent;
  if (input.rsvpRegularPrice !== undefined) patch.rsvp_regular_price = input.rsvpRegularPrice;
  if (input.rsvpEarlyBirdPrice !== undefined) patch.rsvp_early_bird_price = input.rsvpEarlyBirdPrice;
  if (input.rsvpEarlyBirdDeadline !== undefined) patch.rsvp_early_bird_deadline = input.rsvpEarlyBirdDeadline;
  if (input.rsvpCurrency !== undefined) patch.rsvp_currency = input.rsvpCurrency;
  if (input.liveStreamEnabled !== undefined) patch.live_stream_enabled = input.liveStreamEnabled;
  if (input.liveStreamUrl !== undefined) patch.live_stream_url = input.liveStreamUrl;
  if (input.pageStatus !== undefined) patch.page_status = input.pageStatus;

  const { error } = await supabaseAdmin().from("events").update(patch).eq("id", id);
  if (error) throw new Error(`Failed to update event: ${error.message}`);
}

export async function getPublicEventById(id: string): Promise<EventRecord | null> {
  if (!await canViewEvent(id)) return null;
  return getEventById(id);
}
