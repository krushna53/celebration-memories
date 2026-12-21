"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Film,
  ImagePlus,
  Loader2,
  MessageCircle,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { GooglePhotosButton } from "@/features/uploads/components/google-photos-button";
import { cn } from "@/lib/utils";
import { supabaseBrowser } from "@/lib/supabase/client";
import { compressImage } from "@/lib/image-compression";
import {
  confirmHighlightReelUploadAction,
  confirmShareImageUploadAction,
  confirmShareVideoUploadAction,
  detectEventTimezoneAction,
  generateCustomCssAction,
  removeHighlightReelAction,
  removeShareImageAction,
  removeShareVideoAction,
  requestHighlightReelUploadUrlAction,
  requestShareImageUploadUrlAction,
  requestShareVideoUploadUrlAction,
  sendGuestRemindersNowAction,
  sendMemoryNudgeNowAction,
  sendEngagementPushNowAction,
  updateEventAction,
} from "@/features/admin/event-settings/actions";
import { SectionOrderManager } from "@/features/admin/event-settings/section-order-manager";
import { EventSettingsPreview } from "@/features/admin/event-settings/event-settings-preview";
import { normalizeSectionConfig, type SectionConfigItem } from "@/lib/section-registry";
import {
  defaultMessageTemplates,
  INVITE_TEMPLATE_PLACEHOLDERS,
  previewInviteMessage,
} from "@/lib/whatsapp";
import { EVENT_CATEGORY_LABELS, getEventFieldCopy, getWishSectionCopy } from "@/lib/event-category";
import { categoryOptionsBySegment, getEventSegment } from "@/lib/event-segment";
import { formatBytes } from "@/lib/format-bytes";
import { validateCustomCss } from "@/lib/custom-css";
import { buildMapsEmbedUrl, buildMapsSearchUrl } from "@/lib/maps";
import { placeFullAddress, type PlaceSuggestion } from "@/lib/place-search";
import { MapEmbedPreview } from "@/components/forms/map-embed-preview";
import { VenueAutocomplete } from "@/components/forms/venue-autocomplete";
import { buildEventSlugSuggestion, isReservedSlug, isValidSlug, RESERVED_SLUG_MESSAGE } from "@/lib/slug";
import { zonedInputValueToUtcIso, utcIsoToZonedInputValue, listSupportedTimezones } from "@/lib/timezone";
import { parseLiveStreamUrl } from "@/lib/live-stream";
import { EVENT_SLUG } from "@/lib/constants";
import type { EventRecord } from "@/types/event";

const inputClasses =
  "w-full rounded-lg border border-navy-950/15 bg-white px-3 py-2.5 text-sm text-navy-950 placeholder:text-navy-700/40 focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500/30";
const labelClasses = "text-xs font-medium uppercase tracking-[0.15em] text-navy-700/70";
/** Stored end for a "start time only" event — never shown, just keeps "has it ended?" checks working. */
const OPEN_ENDED_DURATION_MS = 5 * 60 * 60 * 1000;

interface EventSettingsFormProps {
  event: EventRecord;
  shareImageUrl: string | null;
  shareVideoUrl: string | null;
  highlightReelUrl: string | null;
  aiCssConfigured: boolean;
  aiCssQuota: { used: number; limit: number } | null;
  storageUsedBytes: number;
  /** Only the platform owner can change an event's storage quota — it's what limits uploads. */
  canEditStorageQuota?: boolean;
  /**
   * A wedding-design event (features/weddings/admin-settings.tsx): its page doesn't look like the generic
   * Live Preview, and its sections are shown/hidden in the wedding card, so both are left out here.
   */
  wedding?: boolean;
}

// Event start/end datetime-local fields are pinned to IST (see
// lib/timezone.ts) rather than the admin's browser timezone — otherwise
// the same event shows different times to admins in different zones.

export function EventSettingsForm({
  event,
  shareImageUrl,
  shareVideoUrl,
  highlightReelUrl,
  aiCssConfigured,
  aiCssQuota,
  storageUsedBytes,
  canEditStorageQuota = false,
  wedding = false,
}: EventSettingsFormProps) {
  const [form, setForm] = useState({
    slug: event.slug,
    category: event.category,
    occasion: event.occasion ?? "",
    honoreeName: event.honoreeName,
    eventTitle: event.eventTitle,
    hostedBy: event.hostedBy,
    startAt: utcIsoToZonedInputValue(event.startAt, event.timezone),
    endAt: utcIsoToZonedInputValue(event.endAt, event.timezone),
    timezone: event.timezone,
    venueName: event.venueName ?? "",
    venueAddress: event.venueAddress ?? "",
    mapsUrl: event.mapsUrl ?? "",
    mapsEmbedUrl: event.mapsEmbedUrl ?? "",
    parkingInfo: event.parkingInfo ?? "",
    dressCode: event.dressCode ?? "",
    visibility: event.visibility,
    shortDescription: event.shortDescription ?? "",
    occasionDate: event.occasionDate ?? "",
    inviteMessageTemplate: event.inviteMessageTemplate ?? "",
    publicRsvpEnabled: event.publicRsvpEnabled,
    publicMemoriesEnabled: event.publicMemoriesEnabled,
    aiAvatarEnabled: event.aiAvatarEnabled,
    aiAvatarDailyMessageLimit: event.aiAvatarDailyMessageLimit,
    liveStreamEnabled: event.liveStreamEnabled,
    liveStreamUrl: event.liveStreamUrl ?? "",
    isPaidEvent: event.isPaidEvent,
    rsvpRegularPrice: event.rsvpRegularPrice ?? null,
    rsvpEarlyBirdPrice: event.rsvpEarlyBirdPrice ?? null,
    rsvpEarlyBirdDeadline: event.rsvpEarlyBirdDeadline
      ? utcIsoToZonedInputValue(event.rsvpEarlyBirdDeadline, event.timezone)
      : "",
    rsvpCurrency: event.rsvpCurrency,
    guestReminderEnabled: event.guestReminderEnabled,
    guestReminderDelayMinutes: event.guestReminderDelayMinutes,
    shareMemoryNudgeEnabled: event.shareMemoryNudgeEnabled,
    shareMemoryNudgeDaysBefore: event.shareMemoryNudgeDaysBefore,
    engagementNotificationsEnabled: event.engagementNotificationsEnabled,
    storageQuotaGb: event.storageQuotaGb,
    additionalNotes: event.additionalNotes ?? "",
    wishMessage: event.wishMessage ?? "",
    customCss: event.customCss ?? "",
    pageStatus: event.pageStatus ?? "published",
  });
  // Mirrors SectionOrderManager's own state (see its onChange prop) so
  // the live preview panel can reflect a reorder/show-hide the instant
  // it happens, without waiting for "Save Section Order" to be pressed.
  const [sectionConfig, setSectionConfig] = useState<SectionConfigItem[]>(() =>
    normalizeSectionConfig(event.sectionConfig),
  );
  const [customCssError, setCustomCssError] = useState<string | null>(null);
  const [slugError, setSlugError] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");
  const [detectingTimezone, setDetectingTimezone] = useState(false);
  const [timezoneError, setTimezoneError] = useState<string | null>(null);
  const [hasEndTime, setHasEndTime] = useState(event.hasEndTime);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [sendingReminders, setSendingReminders] = useState(false);
  const [reminderResult, setReminderResult] = useState<string | null>(null);

  async function handleSendRemindersNow() {
    setSendingReminders(true);
    setReminderResult(null);
    const result = await sendGuestRemindersNowAction(event.id);
    setSendingReminders(false);
    setReminderResult(
      result.success
        ? result.sent > 0
          ? `Sent ${result.sent} reminder${result.sent === 1 ? "" : "s"}.`
          : "No one has an unfinished video/audio to remind right now."
        : result.error,
    );
  }

  const [sendingNudge, setSendingNudge] = useState(false);
  const [nudgeResult, setNudgeResult] = useState<string | null>(null);

  async function handleSendMemoryNudgeNow() {
    setSendingNudge(true);
    setNudgeResult(null);
    const result = await sendMemoryNudgeNowAction(event.id);
    setSendingNudge(false);
    setNudgeResult(
      result.success
        ? result.sent > 0
          ? `Sent ${result.sent} nudge${result.sent === 1 ? "" : "s"}.`
          : "No RSVP'd guests without a shared memory to nudge right now."
        : result.error,
    );
  }

  const [sendingEngagement, setSendingEngagement] = useState(false);
  const [engagementResult, setEngagementResult] = useState<string | null>(null);

  async function handleSendEngagementNow() {
    setSendingEngagement(true);
    setEngagementResult(null);
    const result = await sendEngagementPushNowAction(event.id);
    setSendingEngagement(false);
    setEngagementResult(
      result.success
        ? result.sent > 0
          ? `Sent ${result.sent} notification${result.sent === 1 ? "" : "s"}.`
          : "Nothing new to broadcast right now (no countdown milestone hit, no new content)."
        : result.error,
    );
  }
  const [error, setError] = useState<string | null>(null);
  const [copiedWebPageLink, setCopiedWebPageLink] = useState(false);
  const [copiedRsvpLink, setCopiedRsvpLink] = useState(false);
  const [copiedMemoriesLink, setCopiedMemoriesLink] = useState(false);
  const [copiedDisplayLink, setCopiedDisplayLink] = useState(false);
  const [uploadingShareImage, setUploadingShareImage] = useState(false);
  const [shareImageError, setShareImageError] = useState<string | null>(null);
  const shareImageInputRef = useRef<HTMLInputElement>(null);
  const [uploadingShareVideo, setUploadingShareVideo] = useState(false);
  const [shareVideoError, setShareVideoError] = useState<string | null>(null);
  const shareVideoInputRef = useRef<HTMLInputElement>(null);
  const [uploadingHighlightReel, setUploadingHighlightReel] = useState(false);
  const [highlightReelError, setHighlightReelError] = useState<string | null>(null);
  const highlightReelInputRef = useRef<HTMLInputElement>(null);
  const [aiCssPrompt, setAiCssPrompt] = useState("");
  const [generatingCss, setGeneratingCss] = useState(false);
  const [aiCssGenError, setAiCssGenError] = useState<string | null>(null);
  const [aiCssRemaining, setAiCssRemaining] = useState<number | null>(
    aiCssQuota ? Math.max(aiCssQuota.limit - aiCssQuota.used, 0) : null,
  );

  // Full IANA list from the runtime (see lib/timezone.ts) — computed
  // once, not on every keystroke, since it's a few hundred fixed strings.
  const timezoneOptions = useMemo(() => {
    const options = listSupportedTimezones();
    // The event's current value should always be selectable even if it's
    // somehow outside the runtime's list (e.g. a deprecated zone alias).
    return options.includes(form.timezone) ? options : [form.timezone, ...options];
  }, [form.timezone]);

  async function handleDetectTimezone() {
    if (!form.venueAddress.trim()) return;
    setDetectingTimezone(true);
    setTimezoneError(null);
    try {
      const result = await detectEventTimezoneAction(event.id, form.venueAddress);
      if (result.success) {
        set("timezone", result.timezone);
      } else {
        setTimezoneError(result.error);
      }
    } finally {
      setDetectingTimezone(false);
    }
  }

  function copyWebPageLink() {
    navigator.clipboard.writeText(`${origin}/events/${event.slug}`);
    setCopiedWebPageLink(true);
    setTimeout(() => setCopiedWebPageLink(false), 1500);
  }

  function shareWebPageLinkViaWhatsApp() {
    const link = `${origin}/events/${event.slug}`;
    const text = `${event.hostedBy} warmly invites you to celebrate ${event.honoreeName}'s ${event.eventTitle}: ${link}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  }

  function copyRsvpLink() {
    navigator.clipboard.writeText(`${origin}/events/${event.slug}/rsvp`);
    setCopiedRsvpLink(true);
    setTimeout(() => setCopiedRsvpLink(false), 1500);
  }

  function shareRsvpLinkViaWhatsApp() {
    const link = `${origin}/events/${event.slug}/rsvp`;
    const text = `Please RSVP for ${event.honoreeName}'s ${event.eventTitle} here: ${link}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  }

  function copyMemoriesLink() {
    navigator.clipboard.writeText(`${origin}/events/${event.slug}/memories`);
    setCopiedMemoriesLink(true);
    setTimeout(() => setCopiedMemoriesLink(false), 1500);
  }

  function shareMemoriesLinkViaWhatsApp() {
    const link = `${origin}/events/${event.slug}/memories`;
    const text = `${event.hostedBy} would love a photo or video memory of ${event.honoreeName} — upload one here: ${link}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  }

  function copyDisplayLink() {
    navigator.clipboard.writeText(`${origin}/events/${event.slug}/display`);
    setCopiedDisplayLink(true);
    setTimeout(() => setCopiedDisplayLink(false), 1500);
  }

  function shareDisplayLinkViaWhatsApp() {
    const link = `${origin}/events/${event.slug}/display`;
    const text = `Open this on the TV/projector at the venue for a full-screen slideshow of ${event.honoreeName}'s photos, timeline, and shared memories: ${link}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  }

  async function handleShareImageFile(rawFile: File) {
    setUploadingShareImage(true);
    setShareImageError(null);
    try {
      const file = await compressImage(rawFile);
      const signed = await requestShareImageUploadUrlAction(event.id, file.name, file.type, file.size);
      if (!signed.success) throw new Error(signed.error);

      const { bucket, path, token } = signed.data;
      const { error: uploadError } = await supabaseBrowser().storage.from(bucket).uploadToSignedUrl(path, token, file);
      if (uploadError) throw new Error(uploadError.message);

      const confirmed = await confirmShareImageUploadAction(event.id, path);
      if (!confirmed.success) throw new Error(confirmed.error);

      window.location.reload();
    } catch (err) {
      setShareImageError(err instanceof Error ? err.message : "Upload failed.");
      setUploadingShareImage(false);
    }
  }

  async function handleRemoveShareImage() {
    if (!confirm("Remove the link preview image?")) return;
    setUploadingShareImage(true);
    const result = await removeShareImageAction(event.id);
    if (result.success) {
      window.location.reload();
    } else {
      setShareImageError(result.error);
      setUploadingShareImage(false);
    }
  }

  async function handleShareVideoFile(file: File) {
    setUploadingShareVideo(true);
    setShareVideoError(null);
    try {
      if (file.type !== "video/mp4") {
        throw new Error("Only MP4 video is supported.");
      }
      if (file.size > 20 * 1024 * 1024) {
        throw new Error("File is too large — link-preview videos are limited to 20MB.");
      }

      const signed = await requestShareVideoUploadUrlAction(event.id, file.name, file.type, file.size);
      if (!signed.success) throw new Error(signed.error);

      const { bucket, path, token } = signed.data;
      const { error: uploadError } = await supabaseBrowser().storage.from(bucket).uploadToSignedUrl(path, token, file);
      if (uploadError) throw new Error(uploadError.message);

      const confirmed = await confirmShareVideoUploadAction(event.id, path);
      if (!confirmed.success) throw new Error(confirmed.error);

      window.location.reload();
    } catch (err) {
      setShareVideoError(err instanceof Error ? err.message : "Upload failed.");
      setUploadingShareVideo(false);
    }
  }

  async function handleRemoveShareVideo() {
    if (!confirm("Remove the link preview video?")) return;
    setUploadingShareVideo(true);
    const result = await removeShareVideoAction(event.id);
    if (result.success) {
      window.location.reload();
    } else {
      setShareVideoError(result.error);
      setUploadingShareVideo(false);
    }
  }

  async function handleHighlightReelFile(file: File) {
    setUploadingHighlightReel(true);
    setHighlightReelError(null);
    try {
      if (file.type !== "video/mp4" && file.type !== "video/quicktime") {
        throw new Error("MP4 or MOV video only.");
      }
      if (file.size > 250 * 1024 * 1024) {
        throw new Error("File is too large — highlight reels are limited to 250MB.");
      }

      const signed = await requestHighlightReelUploadUrlAction(event.id, file.name, file.type, file.size);
      if (!signed.success) throw new Error(signed.error);

      const { bucket, path, token } = signed.data;
      const { error: uploadError } = await supabaseBrowser().storage.from(bucket).uploadToSignedUrl(path, token, file);
      if (uploadError) throw new Error(uploadError.message);

      const confirmed = await confirmHighlightReelUploadAction(event.id, path);
      if (!confirmed.success) throw new Error(confirmed.error);

      window.location.reload();
    } catch (err) {
      setHighlightReelError(err instanceof Error ? err.message : "Upload failed.");
      setUploadingHighlightReel(false);
    }
  }

  async function handleRemoveHighlightReel() {
    if (!confirm("Remove the highlight reel from the Big Screen Display?")) return;
    setUploadingHighlightReel(true);
    const result = await removeHighlightReelAction(event.id);
    if (result.success) {
      window.location.reload();
    } else {
      setHighlightReelError(result.error);
      setUploadingHighlightReel(false);
    }
  }

  async function handleGenerateCss() {
    setGeneratingCss(true);
    setAiCssGenError(null);
    try {
      const result = await generateCustomCssAction(event.id, aiCssPrompt);
      if (!result.success) {
        setAiCssGenError(result.error);
        return;
      }
      set("customCss", form.customCss ? `${form.customCss}\n\n${result.css}` : result.css);
      setCustomCssError(null);
      if (result.remaining !== null) setAiCssRemaining(result.remaining);
    } finally {
      setGeneratingCss(false);
    }
  }

  /** Fills every Location field from a place picked in the venue search — all still editable afterward. */
  function applyPlace(place: PlaceSuggestion, timezone: string | null) {
    const full = placeFullAddress(place);
    setForm((f) => ({
      ...f,
      venueName: place.name,
      venueAddress: place.address || place.name,
      mapsUrl: buildMapsSearchUrl(full),
      mapsEmbedUrl: buildMapsEmbedUrl(full),
      timezone: timezone ?? f.timezone,
    }));
    setTimezoneError(null);
    setSaved(false);
  }

  function set<K extends keyof typeof form>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
    setSaved(false);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (form.customCss) {
      const cssError = validateCustomCss(form.customCss);
      if (cssError) {
        setCustomCssError(cssError);
        return;
      }
    }
    setCustomCssError(null);

    const normalizedSlug = form.slug.trim().toLowerCase();
    if (isReservedSlug(normalizedSlug)) {
      setSlugError(RESERVED_SLUG_MESSAGE);
      return;
    }
    if (!isValidSlug(normalizedSlug)) {
      setSlugError(
        "URL slug must be 3-80 characters: lowercase letters, numbers, and hyphens only (no leading, trailing, or double hyphens).",
      );
      return;
    }
    setSlugError(null);
    setSaving(true);

    const result = await updateEventAction(event.id, {
      slug: normalizedSlug,
      category: form.category,
      occasion: form.occasion || null,
      honoreeName: form.honoreeName,
      eventTitle: form.eventTitle,
      hostedBy: form.hostedBy,
      startAt: zonedInputValueToUtcIso(form.startAt, form.timezone),
      endAt: hasEndTime
        ? zonedInputValueToUtcIso(form.endAt, form.timezone)
        : new Date(new Date(zonedInputValueToUtcIso(form.startAt, form.timezone)).getTime() + OPEN_ENDED_DURATION_MS).toISOString(),
      hasEndTime,
      timezone: form.timezone,
      venueName: form.venueName || null,
      venueAddress: form.venueAddress || null,
      mapsUrl: form.mapsUrl || null,
      mapsEmbedUrl: form.mapsEmbedUrl || null,
      parkingInfo: form.parkingInfo || null,
      dressCode: form.dressCode || null,
      visibility: form.visibility,
      shortDescription: form.shortDescription || null,
      occasionDate: form.occasionDate || null,
      inviteMessageTemplate: form.inviteMessageTemplate || null,
      publicRsvpEnabled: form.publicRsvpEnabled,
      publicMemoriesEnabled: form.publicMemoriesEnabled,
      aiAvatarEnabled: form.aiAvatarEnabled,
      aiAvatarDailyMessageLimit: form.aiAvatarDailyMessageLimit,
      liveStreamEnabled: form.liveStreamEnabled,
      liveStreamUrl: form.liveStreamUrl || null,
      isPaidEvent: form.isPaidEvent,
      rsvpRegularPrice: form.rsvpRegularPrice,
      rsvpEarlyBirdPrice: form.rsvpEarlyBirdPrice,
      rsvpEarlyBirdDeadline: form.rsvpEarlyBirdDeadline
        ? zonedInputValueToUtcIso(form.rsvpEarlyBirdDeadline, form.timezone)
        : null,
      rsvpCurrency: form.rsvpCurrency,
      guestReminderEnabled: form.guestReminderEnabled,
      guestReminderDelayMinutes: form.guestReminderDelayMinutes,
      shareMemoryNudgeEnabled: form.shareMemoryNudgeEnabled,
      shareMemoryNudgeDaysBefore: form.shareMemoryNudgeDaysBefore,
      engagementNotificationsEnabled: form.engagementNotificationsEnabled,
      storageQuotaGb: form.storageQuotaGb,
      additionalNotes: form.additionalNotes || null,
      wishMessage: form.wishMessage || null,
      customCss: form.customCss || null,
      pageStatus: form.pageStatus,
    });

    setSaving(false);
    if (result.success) {
      setSaved(true);
    } else {
      setError(result.error);
    }
  }

  const fieldCopy = getEventFieldCopy(form.category);

  const previewData = {
    honoreeName: form.honoreeName,
    hostedBy: form.hostedBy,
    eventTitle: form.eventTitle,
    occasion: form.occasion,
    startAt: form.startAt,
    venueName: form.venueName,
    parkingInfo: form.parkingInfo,
    dressCode: form.dressCode,
    wishMessage: form.wishMessage,
    category: form.category,
    sectionConfig,
  };

  return (
    <div className={wedding ? "grid gap-8" : "grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start"}>
      <form onSubmit={onSubmit} className={wedding ? "grid max-w-5xl gap-8" : "grid max-w-3xl gap-8"}>
        {wedding ? null : (
          <details className="sticky top-2 z-20 rounded-xl border border-gold-500/25 bg-ivory-50/95 p-4 shadow-md backdrop-blur lg:hidden">
            <summary className="cursor-pointer font-display text-sm font-medium text-navy-950">
              Live Preview
            </summary>
            <div className="mt-4 max-h-[60vh] max-w-sm overflow-y-auto">
              <EventSettingsPreview data={previewData} />
            </div>
          </details>
        )}

      <section className="grid gap-4 rounded-xl border border-navy-950/10 bg-white p-5">
        <h2 className="font-display text-lg text-navy-950">Who &amp; What</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelClasses}>Event Type</label>
            <select
              className={`${inputClasses} mt-1.5`}
              value={form.category}
              onChange={(e) => {
                setForm((f) => ({ ...f, category: e.target.value as EventRecord["category"] }));
                setSaved(false);
              }}
            >
              {categoryOptionsBySegment(EVENT_CATEGORY_LABELS).map((group) => (
                <optgroup key={group.segment} label={group.label}>
                  {group.options.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-navy-700/50">
              Changes the wording used for the Wish Message section and Event Details notices below. Corporate
              types also switch guest-facing wording (e.g. &ldquo;Event Wall&rdquo; instead of &ldquo;Memory Wall&rdquo;).
            </p>
          </div>
          <div>
            <label className={labelClasses}>{fieldCopy.honoreeLabel}</label>
            <input
              className={`${inputClasses} mt-1.5`}
              value={form.honoreeName}
              onChange={(e) => set("honoreeName", e.target.value)}
              placeholder={fieldCopy.honoreePlaceholder}
              required
            />
          </div>
          <div>
            {/* Optional: wedding sites made on the design page have no host, and a required-but-empty field here blocked the whole Save. */}
            <label className={labelClasses}>{fieldCopy.hostedByLabel} (optional)</label>
            <input
              className={`${inputClasses} mt-1.5`}
              value={form.hostedBy}
              onChange={(e) => set("hostedBy", e.target.value)}
              placeholder={fieldCopy.hostedByPlaceholder}
            />
          </div>
          <div>
            <label className={labelClasses}>Occasion</label>
            <input
              className={`${inputClasses} mt-1.5`}
              placeholder="e.g. 75th Birthday Celebration"
              value={form.occasion}
              onChange={(e) => set("occasion", e.target.value)}
            />
          </div>
          <div>
            <label className={labelClasses}>Tagline (optional)</label>
            <input
              className={`${inputClasses} mt-1.5`}
              placeholder="e.g. 75 Years of Love"
              value={form.eventTitle}
              onChange={(e) => set("eventTitle", e.target.value)}
            />
          </div>
        </div>
      </section>

      <section className="grid gap-4 rounded-xl border border-navy-950/10 bg-white p-5">
        <h2 className="font-display text-lg text-navy-950">URL Slug</h2>
        {event.slug === EVENT_SLUG ? (
          <p className="text-xs leading-relaxed text-navy-700/60">
            This is the flagship event and its address can&rsquo;t be changed
            here — a few other parts of the platform still look it up by
            this exact URL.
          </p>
        ) : (
          <p className="text-xs leading-relaxed text-navy-700/60">
            Changing this changes your event&rsquo;s public web address — any link
            you&rsquo;ve already shared (WhatsApp, printed invitations, etc.) using
            the old address will stop working. Only change it if you&rsquo;re sure.
          </p>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex-1">
            <label className={labelClasses}>Slug</label>
            <input
              className={`${inputClasses} mt-1.5`}
              value={form.slug}
              onChange={(e) => {
                set("slug", e.target.value);
                setSlugError(null);
              }}
              disabled={event.slug === EVENT_SLUG}
              required
            />
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={event.slug === EVENT_SLUG}
            onClick={() => {
              set("slug", buildEventSlugSuggestion(form.honoreeName, form.occasion || form.eventTitle));
              setSlugError(null);
            }}
          >
            Generate from Name
          </Button>
        </div>
        {slugError ? <p className="text-sm text-red-600">{slugError}</p> : null}
        {origin ? (
          <p className="text-xs text-navy-700/50">
            Your event&rsquo;s address will be{" "}
            {form.slug && form.slug === event.slug ? (
              <a
                href={`${origin}/events/${form.slug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="break-all rounded bg-navy-950/5 px-1.5 py-0.5 font-mono text-gold-700 underline underline-offset-2 hover:text-gold-800"
              >
                {origin}/events/{form.slug}
              </a>
            ) : (
              <>
                <code className="break-all rounded bg-navy-950/5 px-1.5 py-0.5">
                  {origin}/events/{form.slug || "..."}
                </code>{" "}
                (save to open the new address)
              </>
            )}
          </p>
        ) : null}
      </section>

      <section className="grid gap-4 rounded-xl border border-navy-950/10 bg-white p-5">
        <h2 className="font-display text-lg text-navy-950">Date &amp; Time</h2>
        <p className="text-xs leading-relaxed text-navy-700/60">
          &ldquo;Starts / Ends&rdquo; is when the <em>celebration</em> takes place —
          this drives the countdown, RSVP window, and everywhere a date/time
          shows on the site. If the actual occasion (e.g. a real birthdate or
          anniversary date) falls on a different day than the party, add it
          separately below — it&rsquo;s optional and purely informational.
          Times are in India Standard Time (IST), regardless of your own
          device&rsquo;s timezone.
        </p>
        {event.datePollOpen ? (
          <p className="rounded-lg border border-gold-500/30 bg-gold-500/10 px-3 py-2 text-sm text-navy-950">
            Guests are voting on the date, so these fields are locked and guests see &ldquo;Date to be
            decided&rdquo;.{" "}
            <a href="#date-poll-settings" className="font-medium text-gold-700 underline underline-offset-2">
              Finalise a date in the Date poll card
            </a>{" "}
            to set them.
          </p>
        ) : (
          <p className="text-xs text-navy-700/60">
            Not sure of the date yet?{" "}
            <a href="#date-poll-settings" className="font-medium text-gold-700 underline underline-offset-2">
              Let guests vote on it
            </a>
            .
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelClasses}>Celebration Starts</label>
            <input
              type="datetime-local"
              className={`${inputClasses} mt-1.5`}
              value={form.startAt}
              onChange={(e) => set("startAt", e.target.value)}
              disabled={event.datePollOpen}
              required
            />
          </div>
          {hasEndTime ? (
            <div>
              <label className={labelClasses}>Celebration Ends</label>
              <input
                type="datetime-local"
                className={`${inputClasses} mt-1.5`}
                value={form.endAt}
                onChange={(e) => set("endAt", e.target.value)}
                disabled={event.datePollOpen}
                required
              />
            </div>
          ) : null}
          <label className="flex items-start gap-2.5 self-end text-sm text-navy-950 sm:col-span-2">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 accent-gold-500"
              checked={hasEndTime}
              disabled={event.datePollOpen}
              onChange={(e) => {
                setHasEndTime(e.target.checked);
                setSaved(false);
              }}
            />
            <span>
              Add an end time
              <span className="block text-xs text-navy-700/60">
                Leave this off to show just the start everywhere, e.g. &ldquo;7:00 PM onwards&rdquo;.
              </span>
            </span>
          </label>
          <div>
            <label className={labelClasses}>Actual Occasion Date (optional)</label>
            <input
              type="date"
              className={`${inputClasses} mt-1.5`}
              value={form.occasionDate}
              onChange={(e) => set("occasionDate", e.target.value)}
            />
            <p className="mt-1.5 text-xs text-navy-700/50">
              e.g. Mahesh&rsquo;s real birthdate, if the party is held on a
              different day.
            </p>
          </div>
        </div>
      </section>

      <section className="grid gap-4 rounded-xl border border-navy-950/10 bg-white p-5">
        <h2 className="font-display text-lg text-navy-950">Location</h2>
        <div>
          <label className={labelClasses}>Find your venue</label>
          <div className="mt-1.5">
            <VenueAutocomplete inputClassName={inputClasses} onSelect={applyPlace} />
          </div>
          <p className="mt-1.5 text-xs text-navy-700/50">
            Pick a match to fill in the venue, address, timezone, directions link and map automatically — or edit
            the fields below by hand.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelClasses}>Venue Name</label>
            <input
              className={`${inputClasses} mt-1.5`}
              value={form.venueName}
              onChange={(e) => set("venueName", e.target.value)}
            />
          </div>
          <div>
            <label className={labelClasses}>Venue Address</label>
            <input
              className={`${inputClasses} mt-1.5`}
              value={form.venueAddress}
              onChange={(e) => set("venueAddress", e.target.value)}
            />
          </div>
          <div>
            <label className={labelClasses}>Timezone</label>
            <div className="mt-1.5 flex gap-2">
              <select
                className={inputClasses}
                value={form.timezone}
                onChange={(e) => set("timezone", e.target.value)}
              >
                {timezoneOptions.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0"
                disabled={!form.venueAddress.trim() || detectingTimezone}
                onClick={handleDetectTimezone}
              >
                {detectingTimezone ? "Detecting…" : "Detect"}
              </Button>
            </div>
            <p className="mt-1.5 text-xs text-navy-700/50">
              Used for every date/time shown to guests — countdown, invite, RSVP, Event Day. &ldquo;Detect&rdquo;
              looks this up from the Venue Address above (no API key needed); you can also pick one manually.
            </p>
            {timezoneError ? <p className="mt-1 text-xs text-red-600">{timezoneError}</p> : null}
          </div>
          <div>
            <label className={labelClasses}>Google Maps Directions URL</label>
            <div className="mt-1.5 flex gap-2">
              <input
                className={inputClasses}
                placeholder="https://maps.google.com/..."
                value={form.mapsUrl}
                onChange={(e) => set("mapsUrl", e.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0"
                disabled={!form.venueAddress.trim()}
                onClick={() => set("mapsUrl", buildMapsSearchUrl(form.venueAddress))}
              >
                Generate
              </Button>
            </div>
            <p className="mt-1.5 text-xs text-navy-700/50">
              &ldquo;Generate&rdquo; builds this from the Venue Address above — no API key needed. Overwrites
              whatever&rsquo;s in this field.
            </p>
          </div>
          <div>
            <label className={labelClasses}>Google Maps Embed URL</label>
            <div className="mt-1.5 flex gap-2">
              <input
                className={inputClasses}
                placeholder="https://www.google.com/maps/embed?..."
                value={form.mapsEmbedUrl}
                onChange={(e) => set("mapsEmbedUrl", e.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0"
                disabled={!form.venueAddress.trim()}
                onClick={() => set("mapsEmbedUrl", buildMapsEmbedUrl(form.venueAddress))}
              >
                Generate
              </Button>
            </div>
          </div>
          {form.mapsEmbedUrl ? (
            <div className="sm:col-span-2">
              <MapEmbedPreview embedUrl={form.mapsEmbedUrl} title={form.venueName || "Venue map"} />
            </div>
          ) : null}
          <div>
            <label className={labelClasses}>Parking Info</label>
            <input
              className={`${inputClasses} mt-1.5`}
              value={form.parkingInfo}
              onChange={(e) => set("parkingInfo", e.target.value)}
            />
          </div>
          <div>
            <label className={labelClasses}>Dress Code</label>
            <input
              className={`${inputClasses} mt-1.5`}
              value={form.dressCode}
              onChange={(e) => set("dressCode", e.target.value)}
            />
          </div>
        </div>
      </section>

      <section className="grid gap-4 rounded-xl border border-navy-950/10 bg-white p-5">
        <h2 className="font-display text-lg text-navy-950">Notices &amp; Wish Message</h2>
        <div>
          <label className={labelClasses}>
            {getWishSectionCopy(form.category).noticesTitle} (shown in Event Details)
          </label>
          <textarea
            className={`${inputClasses} mt-1.5 min-h-[90px] resize-y`}
            placeholder={"e.g. No gifts please\nDress code: Formal\nParking available on-site"}
            value={form.additionalNotes}
            onChange={(e) => set("additionalNotes", e.target.value)}
          />
          <p className="mt-1.5 text-xs text-navy-700/50">
            One line per notice — each shows as its own line on the site.
          </p>
        </div>
        <div>
          <label className={labelClasses}>
            {getWishSectionCopy(form.category).title} (its own section below RSVP)
          </label>
          <textarea
            className={`${inputClasses} mt-1.5 min-h-[90px] resize-y`}
            placeholder={getWishSectionCopy(form.category).placeholder}
            value={form.wishMessage}
            onChange={(e) => set("wishMessage", e.target.value)}
          />
          <p className="mt-1.5 text-xs text-navy-700/50">
            Optional — leave blank and this section won&rsquo;t show at all.
            Reorder or hide it like any other section under Homepage Sections below.
          </p>
        </div>
      </section>

      <section className="grid gap-4 rounded-xl border border-navy-950/10 bg-white p-5">
        <h2 className="font-display text-lg text-navy-950">Public Listing</h2>
        <div>
          <label className={labelClasses}>Visibility</label>
          <div className="mt-1.5 flex gap-2">
            <button
              type="button"
              onClick={() => {
                setForm((f) => ({ ...f, visibility: "public" }));
                setSaved(false);
              }}
              className={`rounded-lg border px-4 py-2 text-sm font-medium transition-luxury duration-300 ${
                form.visibility === "public"
                  ? "border-gold-500 bg-gold-500/10 text-gold-700"
                  : "border-navy-950/15 text-navy-700/70 hover:border-navy-950/30"
              }`}
            >
              Public — listed on /events
            </button>
            <button
              type="button"
              onClick={() => {
                setForm((f) => ({ ...f, visibility: "private" }));
                setSaved(false);
              }}
              className={`rounded-lg border px-4 py-2 text-sm font-medium transition-luxury duration-300 ${
                form.visibility === "private"
                  ? "border-gold-500 bg-gold-500/10 text-gold-700"
                  : "border-navy-950/15 text-navy-700/70 hover:border-navy-950/30"
              }`}
            >
              Private — link only
            </button>
          </div>
          <p className="mt-2 text-xs text-navy-700/60">
            Either way, the site is always reachable at its direct link — this only
            controls whether it shows up in the public events directory.
          </p>
        </div>
        <div>
          <label className={labelClasses}>Short Description (for the directory card)</label>
          <input
            className={`${inputClasses} mt-1.5`}
            placeholder="e.g. A joyful evening celebrating 75 years, with family and friends."
            value={form.shortDescription}
            onChange={(e) => set("shortDescription", e.target.value)}
            maxLength={160}
          />
        </div>
      </section>

      {/* ── Page Status ── */}
      <section className="grid gap-4 rounded-xl border border-navy-950/10 bg-white p-5">
        <div>
          <h2 className="font-display text-lg text-navy-950">Page Status</h2>
          <p className="mt-1 text-xs text-navy-700/60">
            Choose what happens to your event page after the celebration is over.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => { setForm((f) => ({ ...f, pageStatus: "published" })); setSaved(false); }}
            className={`flex-1 rounded-lg border px-4 py-3 text-left text-sm transition-luxury duration-300 ${
              form.pageStatus === "published"
                ? "border-green-500 bg-green-500/8 text-green-800"
                : "border-navy-950/15 text-navy-700/70 hover:border-navy-950/30"
            }`}
          >
            <span className="block font-semibold">✓ Keep page live</span>
            <span className="mt-0.5 block text-xs opacity-70">
              Guests can still visit, browse photos, and relive the memories.
            </span>
          </button>
          <button
            type="button"
            onClick={() => { setForm((f) => ({ ...f, pageStatus: "unpublished" })); setSaved(false); }}
            className={`flex-1 rounded-lg border px-4 py-3 text-left text-sm transition-luxury duration-300 ${
              form.pageStatus === "unpublished"
                ? "border-amber-500 bg-amber-500/8 text-amber-800"
                : "border-navy-950/15 text-navy-700/70 hover:border-navy-950/30"
            }`}
          >
            <span className="block font-semibold">✕ Take page offline</span>
            <span className="mt-0.5 block text-xs opacity-70">
              Visitors see an &ldquo;Event has ended&rdquo; message. You can restore it any time.
            </span>
          </button>
        </div>
        {form.pageStatus === "unpublished" && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            <strong>Page is currently offline.</strong> Direct links and shared invitations will show an &ldquo;Event has ended&rdquo; screen instead of the full site. Switch back to &ldquo;Keep page live&rdquo; and save to restore it.
          </p>
        )}
      </section>

      <section className="grid gap-4 rounded-xl border border-navy-950/10 bg-white p-5">
        <h2 className="font-display text-lg text-navy-950">WhatsApp Invite Message</h2>
        <p className="text-xs leading-relaxed text-navy-700/60">
          Customize the wording sent when an admin taps WhatsApp next to a
          guest on the Invitees page. Leave blank to use the default
          wording. Use these placeholders — they&rsquo;re swapped in per
          guest:
        </p>
        <div className="flex flex-wrap gap-2">
          {INVITE_TEMPLATE_PLACEHOLDERS.map((p) => (
            <code
              key={p.token}
              title={p.description}
              className="rounded-md bg-navy-950/5 px-2 py-1 text-xs text-navy-700"
            >
              {p.token}
            </code>
          ))}
        </div>
        <div>
          <label className={labelClasses}>Message Template (optional)</label>
          <textarea
            className={`${inputClasses} mt-1.5 min-h-[110px] resize-y font-mono text-xs`}
            placeholder={defaultMessageTemplates(getEventSegment(form.category)).invite}
            value={form.inviteMessageTemplate}
            onChange={(e) => set("inviteMessageTemplate", e.target.value)}
          />
        </div>
        <div>
          <span className={labelClasses}>Preview</span>
          <div className="mt-1.5 whitespace-pre-wrap rounded-lg border border-dashed border-navy-950/15 bg-navy-950/[0.02] p-3 text-xs text-navy-700">
            {previewInviteMessage(
              form.inviteMessageTemplate || defaultMessageTemplates(getEventSegment(form.category)).invite,
              form.hostedBy,
              form.honoreeName,
            )}
          </div>
        </div>
      </section>

      <section className="grid gap-4 rounded-xl border border-navy-950/10 bg-white p-5">
        <h2 className="font-display text-lg text-navy-950">Homepage Sections</h2>
        <p className="text-xs leading-relaxed text-navy-700/60">
          Reorder or hide sections on your public homepage — for example,
          hide Timeline until you&rsquo;ve added milestones, or move Gallery
          higher. Changes apply immediately to the live site once saved.
        </p>
        <SectionOrderManager eventId={event.id} initialConfig={event.sectionConfig} onChange={setSectionConfig} wedding={wedding} />
      </section>

      <section className="grid gap-4 rounded-xl border border-navy-950/10 bg-white p-5">
        <h2 className="font-display text-lg text-navy-950">Link Preview Image</h2>
        <p className="text-xs leading-relaxed text-navy-700/60">
          The image shown when your site or an invite link is shared on
          WhatsApp, Facebook, X, or iMessage. Without one, we fall back to
          your oldest Gallery photo, then no image at all — upload one here
          for full control. A wide photo (1200×630 or similar) works best.
        </p>
        <div className="flex items-center gap-4">
          {shareImageUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={shareImageUrl}
              alt="Current link preview"
              className="h-20 w-36 rounded-lg border border-navy-950/10 object-cover"
            />
          ) : (
            <div className="flex h-20 w-36 items-center justify-center rounded-lg border border-dashed border-navy-950/15 text-navy-700/30">
              <ImagePlus size={22} />
            </div>
          )}
          <div className="flex flex-col gap-2">
            <input
              ref={shareImageInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && handleShareImageFile(e.target.files[0])}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={uploadingShareImage}
              onClick={() => shareImageInputRef.current?.click()}
            >
              {uploadingShareImage ? (
                <Loader2 className="animate-spin" size={14} />
              ) : (
                <Upload size={14} />
              )}
              {shareImageUrl ? "Replace" : "Upload"}
            </Button>
            {!uploadingShareImage ? (
              <GooglePhotosButton variant="compact" max={1} onFiles={(files) => files[0] && handleShareImageFile(files[0])} />
            ) : null}
            {shareImageUrl ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={uploadingShareImage}
                onClick={handleRemoveShareImage}
                className="text-red-600 hover:bg-red-50"
              >
                <Trash2 size={14} /> Remove
              </Button>
            ) : null}
          </div>
        </div>
        {shareImageError ? <p className="text-sm text-red-600">{shareImageError}</p> : null}
      </section>

      <section className="grid gap-4 rounded-xl border border-navy-950/10 bg-white p-5">
        <h2 className="font-display text-lg text-navy-950">Link Preview Video (optional)</h2>
        <p className="text-xs leading-relaxed text-navy-700/60">
          An optional short video shown instead of the image above — but{" "}
          <strong>only on Telegram</strong>. WhatsApp, Facebook, and Messenger all ignore
          video previews entirely and will keep showing your Link Preview Image regardless —
          this is a platform limitation, not a bug. Keep the image configured above either way.
        </p>
        <div className="flex items-center gap-4">
          {shareVideoUrl ? (
            <video src={shareVideoUrl} controls className="h-20 w-36 rounded-lg border border-navy-950/10 object-cover" />
          ) : (
            <div className="flex h-20 w-36 items-center justify-center rounded-lg border border-dashed border-navy-950/15 text-navy-700/30">
              <Film size={22} />
            </div>
          )}
          <div className="flex flex-col gap-2">
            <input
              ref={shareVideoInputRef}
              type="file"
              accept="video/mp4"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && handleShareVideoFile(e.target.files[0])}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={uploadingShareVideo}
              onClick={() => shareVideoInputRef.current?.click()}
            >
              {uploadingShareVideo ? (
                <Loader2 className="animate-spin" size={14} />
              ) : (
                <Upload size={14} />
              )}
              {shareVideoUrl ? "Replace" : "Upload"}
            </Button>
            {shareVideoUrl ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={uploadingShareVideo}
                onClick={handleRemoveShareVideo}
                className="text-red-600 hover:bg-red-50"
              >
                <Trash2 size={14} /> Remove
              </Button>
            ) : null}
          </div>
        </div>
        <p className="text-xs text-navy-700/50">MP4 only, up to 20MB — keep it short (a few seconds).</p>
        {shareVideoError ? <p className="text-sm text-red-600">{shareVideoError}</p> : null}
      </section>

      <section className="grid gap-4 rounded-xl border border-navy-950/10 bg-white p-5">
        <h2 className="font-display text-lg text-navy-950">Your Event Page</h2>
        <p className="text-xs leading-relaxed text-navy-700/60">
          The main site — hero, event details, gallery, timeline, RSVP, and Memory Wall all in
          one link. This is the one to put in a WhatsApp broadcast, on social media, or anywhere
          you&rsquo;d share the celebration itself.
        </p>
        {origin ? (
          <div>
            <label className={labelClasses}>Event Page Link</label>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                readOnly
                value={`${origin}/events/${event.slug}`}
                className={`${inputClasses} bg-navy-950/[0.02] text-navy-700/80`}
              />
              <Button type="button" variant="outline" onClick={copyWebPageLink}>
                {copiedWebPageLink ? <Check size={15} /> : <Copy size={15} />}
              </Button>
              <Button type="button" variant="outline" onClick={shareWebPageLinkViaWhatsApp}>
                <MessageCircle size={15} />
              </Button>
            </div>
          </div>
        ) : null}
      </section>

      <section className="grid gap-4 rounded-xl border border-navy-950/10 bg-white p-5">
        <h2 className="font-display text-lg text-navy-950">Public RSVP Link</h2>
        <p className="text-xs leading-relaxed text-navy-700/60">
          By default, RSVPs only work through each guest&rsquo;s personal
          invitation link. If you can&rsquo;t collect everyone&rsquo;s contact
          details ahead of time to send individual links, turn this on to get
          a single shareable RSVP link instead — anyone with the link can
          submit their own RSVP, matched by phone number if they come back to
          update it. Trade-off: it&rsquo;s less precise than personal links
          (no per-guest open/visit tracking, and a mistyped phone number could
          overwrite someone else&rsquo;s response), so only turn it on if
          sending individual links genuinely isn&rsquo;t practical for this
          event.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setForm((f) => ({ ...f, publicRsvpEnabled: false }));
              setSaved(false);
            }}
            className={`rounded-lg border px-4 py-2 text-sm font-medium transition-luxury duration-300 ${
              !form.publicRsvpEnabled
                ? "border-gold-500 bg-gold-500/10 text-gold-700"
                : "border-navy-950/15 text-navy-700/70 hover:border-navy-950/30"
            }`}
          >
            Off — personal links only
          </button>
          <button
            type="button"
            onClick={() => {
              setForm((f) => ({ ...f, publicRsvpEnabled: true }));
              setSaved(false);
            }}
            className={`rounded-lg border px-4 py-2 text-sm font-medium transition-luxury duration-300 ${
              form.publicRsvpEnabled
                ? "border-gold-500 bg-gold-500/10 text-gold-700"
                : "border-navy-950/15 text-navy-700/70 hover:border-navy-950/30"
            }`}
          >
            On — shared RSVP link
          </button>
        </div>
        {form.publicRsvpEnabled && origin ? (
          <div>
            <label className={labelClasses}>Shareable RSVP Link</label>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                readOnly
                value={`${origin}/events/${event.slug}/rsvp`}
                className={`${inputClasses} bg-navy-950/[0.02] text-navy-700/80`}
              />
              <Button type="button" variant="outline" onClick={copyRsvpLink}>
                {copiedRsvpLink ? <Check size={15} /> : <Copy size={15} />}
              </Button>
              <Button type="button" variant="outline" onClick={shareRsvpLinkViaWhatsApp}>
                <MessageCircle size={15} />
              </Button>
            </div>
            <p className="mt-1.5 text-xs text-navy-700/50">
              Share this on WhatsApp status, a flyer, or anywhere else — every
              visitor can RSVP themselves.
            </p>
          </div>
        ) : null}
      </section>

      <section className="grid gap-4 rounded-xl border border-navy-950/10 bg-white p-5">
        <h2 className="font-display text-lg text-navy-950">Share-a-Memory Link</h2>
        <p className="text-xs leading-relaxed text-navy-700/60">
          A single link relatives can open to upload a photo, video, or audio
          memory — no personal invitation link needed. Perfect for texting to
          family who won&rsquo;t be sent a formal invite. Just like a personal
          link, every upload waits for your approval on the Memories page
          before it appears on the public Memory Wall.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setForm((f) => ({ ...f, publicMemoriesEnabled: false }));
              setSaved(false);
            }}
            className={`rounded-lg border px-4 py-2 text-sm font-medium transition-luxury duration-300 ${
              !form.publicMemoriesEnabled
                ? "border-gold-500 bg-gold-500/10 text-gold-700"
                : "border-navy-950/15 text-navy-700/70 hover:border-navy-950/30"
            }`}
          >
            Off
          </button>
          <button
            type="button"
            onClick={() => {
              setForm((f) => ({ ...f, publicMemoriesEnabled: true }));
              setSaved(false);
            }}
            className={`rounded-lg border px-4 py-2 text-sm font-medium transition-luxury duration-300 ${
              form.publicMemoriesEnabled
                ? "border-gold-500 bg-gold-500/10 text-gold-700"
                : "border-navy-950/15 text-navy-700/70 hover:border-navy-950/30"
            }`}
          >
            On — shared memory link
          </button>
        </div>
        {form.publicMemoriesEnabled && origin ? (
          <div>
            <label className={labelClasses}>Shareable Memories Link</label>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                readOnly
                value={`${origin}/events/${event.slug}/memories`}
                className={`${inputClasses} bg-navy-950/[0.02] text-navy-700/80`}
              />
              <Button type="button" variant="outline" onClick={copyMemoriesLink}>
                {copiedMemoriesLink ? <Check size={15} /> : <Copy size={15} />}
              </Button>
              <Button type="button" variant="outline" onClick={shareMemoriesLinkViaWhatsApp}>
                <MessageCircle size={15} />
              </Button>
            </div>
            <p className="mt-1.5 text-xs text-navy-700/50">
              Opens straight to a video upload button — relatives just tap,
              record or choose a file, and send.
            </p>
          </div>
        ) : null}
      </section>

      <section className="grid gap-4 rounded-xl border border-navy-950/10 bg-white p-5">
        <h2 className="font-display text-lg text-navy-950">AI Avatar</h2>
        <p className="text-xs leading-relaxed text-navy-700/60">
          A small floating host on your public event page that greets guests and answers questions about the
          venue, timing, dress code, and anything else set on this page — grounded only in your own event
          details, never invented. This calls a paid AI API per message, so it&rsquo;s off by default and capped
          at a daily message limit you control below.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setForm((f) => ({ ...f, aiAvatarEnabled: false }));
              setSaved(false);
            }}
            className={`rounded-lg border px-4 py-2 text-sm font-medium transition-luxury duration-300 ${
              !form.aiAvatarEnabled
                ? "border-gold-500 bg-gold-500/10 text-gold-700"
                : "border-navy-950/15 text-navy-700/70 hover:border-navy-950/30"
            }`}
          >
            Off
          </button>
          <button
            type="button"
            onClick={() => {
              setForm((f) => ({ ...f, aiAvatarEnabled: true }));
              setSaved(false);
            }}
            className={`rounded-lg border px-4 py-2 text-sm font-medium transition-luxury duration-300 ${
              form.aiAvatarEnabled
                ? "border-gold-500 bg-gold-500/10 text-gold-700"
                : "border-navy-950/15 text-navy-700/70 hover:border-navy-950/30"
            }`}
          >
            On — show the AI Avatar
          </button>
        </div>
        {form.aiAvatarEnabled ? (
          <div>
            <label className={labelClasses}>Daily message limit (across all guests combined)</label>
            <input
              type="number"
              min={1}
              max={2000}
              value={form.aiAvatarDailyMessageLimit}
              onChange={(e) => {
                setForm((f) => ({ ...f, aiAvatarDailyMessageLimit: Number(e.target.value) || 1 }));
                setSaved(false);
              }}
              className={`${inputClasses} max-w-[10rem]`}
            />
            <p className="mt-1.5 text-xs text-navy-700/50">
              Once this many messages have been answered today, the Avatar tells guests to check back tomorrow or
              contact you directly — a safety cap on cost, not a guest-visible feature.
            </p>
          </div>
        ) : null}
      </section>

      <section className="grid gap-4 rounded-xl border border-navy-950/10 bg-white p-5">
        <h2 className="font-display text-lg text-navy-950">Live Stream</h2>
        <p className="text-xs leading-relaxed text-navy-700/60">
          Paste a YouTube Live or Facebook Live link and it embeds as its own section on your event page — for
          relatives who can&rsquo;t make it in person. The stream itself still runs through YouTube/Facebook; this
          just embeds it here. Turn it off between events without losing the saved link.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setForm((f) => ({ ...f, liveStreamEnabled: false }));
              setSaved(false);
            }}
            className={`rounded-lg border px-4 py-2 text-sm font-medium transition-luxury duration-300 ${
              !form.liveStreamEnabled
                ? "border-gold-500 bg-gold-500/10 text-gold-700"
                : "border-navy-950/15 text-navy-700/70 hover:border-navy-950/30"
            }`}
          >
            Off
          </button>
          <button
            type="button"
            onClick={() => {
              setForm((f) => ({ ...f, liveStreamEnabled: true }));
              setSaved(false);
            }}
            className={`rounded-lg border px-4 py-2 text-sm font-medium transition-luxury duration-300 ${
              form.liveStreamEnabled
                ? "border-gold-500 bg-gold-500/10 text-gold-700"
                : "border-navy-950/15 text-navy-700/70 hover:border-navy-950/30"
            }`}
          >
            On — show the Live Stream section
          </button>
        </div>
        {form.liveStreamEnabled ? (
          <div>
            <label className={labelClasses}>YouTube Live or Facebook Live URL</label>
            <input
              type="url"
              value={form.liveStreamUrl}
              onChange={(e) => {
                setForm((f) => ({ ...f, liveStreamUrl: e.target.value }));
                setSaved(false);
              }}
              placeholder="https://www.youtube.com/watch?v=... or https://www.facebook.com/.../videos/..."
              className={inputClasses}
            />
            {form.liveStreamUrl.trim() ? (
              parseLiveStreamUrl(form.liveStreamUrl).embedUrl ? (
                <p className="mt-1.5 text-xs text-green-700">Looks good — this will embed on your event page.</p>
              ) : (
                <p className="mt-1.5 text-xs text-red-600">
                  That doesn&rsquo;t look like a YouTube or Facebook video URL — double-check the link.
                </p>
              )
            ) : (
              <p className="mt-1.5 text-xs text-navy-700/50">
                Paste the normal share/watch link — not an embed code.
              </p>
            )}
          </div>
        ) : null}
      </section>

      <section className="grid gap-4 rounded-xl border border-navy-950/10 bg-white p-5">
        <h2 className="font-display text-lg text-navy-950">Paid Registration</h2>
        <p className="text-xs leading-relaxed text-navy-700/60">
          Require payment to confirm a &ldquo;coming&rdquo; RSVP — mainly for paid workshops. Guests pay through
          your own payment method (see &ldquo;My Payment Method&rdquo; in the sidebar) once the site owner has
          approved it.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setForm((f) => ({ ...f, isPaidEvent: false }));
              setSaved(false);
            }}
            className={`rounded-lg border px-4 py-2 text-sm font-medium transition-luxury duration-300 ${
              !form.isPaidEvent
                ? "border-gold-500 bg-gold-500/10 text-gold-700"
                : "border-navy-950/15 text-navy-700/70 hover:border-navy-950/30"
            }`}
          >
            Off — free to RSVP
          </button>
          <button
            type="button"
            onClick={() => {
              setForm((f) => ({ ...f, isPaidEvent: true }));
              setSaved(false);
            }}
            className={`rounded-lg border px-4 py-2 text-sm font-medium transition-luxury duration-300 ${
              form.isPaidEvent
                ? "border-gold-500 bg-gold-500/10 text-gold-700"
                : "border-navy-950/15 text-navy-700/70 hover:border-navy-950/30"
            }`}
          >
            On — require payment
          </button>
        </div>
        {form.isPaidEvent ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClasses}>Regular Price</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.rsvpRegularPrice ?? ""}
                onChange={(e) => {
                  const value = e.target.value === "" ? null : Number(e.target.value);
                  setForm((f) => ({ ...f, rsvpRegularPrice: value }));
                  setSaved(false);
                }}
                className={inputClasses}
              />
            </div>
            <div>
              <label className={labelClasses}>Currency</label>
              <input
                value={form.rsvpCurrency}
                maxLength={3}
                onChange={(e) => {
                  setForm((f) => ({ ...f, rsvpCurrency: e.target.value.toUpperCase() }));
                  setSaved(false);
                }}
                className={`${inputClasses} w-24 uppercase`}
              />
            </div>
            <div>
              <label className={labelClasses}>Early-Bird Price (optional)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.rsvpEarlyBirdPrice ?? ""}
                onChange={(e) => {
                  const value = e.target.value === "" ? null : Number(e.target.value);
                  setForm((f) => ({ ...f, rsvpEarlyBirdPrice: value }));
                  setSaved(false);
                }}
                className={inputClasses}
              />
            </div>
            <div>
              <label className={labelClasses}>Early-Bird Deadline</label>
              <input
                type="datetime-local"
                value={form.rsvpEarlyBirdDeadline}
                onChange={(e) => {
                  setForm((f) => ({ ...f, rsvpEarlyBirdDeadline: e.target.value }));
                  setSaved(false);
                }}
                className={inputClasses}
              />
              <p className="mt-1.5 text-xs text-navy-700/50">
                Before this time, the early-bird price applies. At/after, the regular price applies.
              </p>
            </div>
          </div>
        ) : null}
      </section>

      <section className="grid gap-4 rounded-xl border border-navy-950/10 bg-white p-5">
        <h2 className="font-display text-lg text-navy-950">Guest Reminders</h2>
        <p className="text-xs leading-relaxed text-navy-700/60">
          If a guest starts recording or picking a video/audio message but never finishes uploading it, they can
          opt in (right on the upload screen) to a one-time push notification reminding them to finish — a real
          notification on their phone/browser, even if they&rsquo;ve closed the site. Free, no paid API involved.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setForm((f) => ({ ...f, guestReminderEnabled: false }));
              setSaved(false);
            }}
            className={`rounded-lg border px-4 py-2 text-sm font-medium transition-luxury duration-300 ${
              !form.guestReminderEnabled
                ? "border-gold-500 bg-gold-500/10 text-gold-700"
                : "border-navy-950/15 text-navy-700/70 hover:border-navy-950/30"
            }`}
          >
            Off
          </button>
          <button
            type="button"
            onClick={() => {
              setForm((f) => ({ ...f, guestReminderEnabled: true }));
              setSaved(false);
            }}
            className={`rounded-lg border px-4 py-2 text-sm font-medium transition-luxury duration-300 ${
              form.guestReminderEnabled
                ? "border-gold-500 bg-gold-500/10 text-gold-700"
                : "border-navy-950/15 text-navy-700/70 hover:border-navy-950/30"
            }`}
          >
            On — remind automatically
          </button>
        </div>
        {form.guestReminderEnabled ? (
          <div>
            <label className={labelClasses}>Wait this long before reminding (minutes)</label>
            <input
              type="number"
              min={5}
              max={1440}
              value={form.guestReminderDelayMinutes}
              onChange={(e) => {
                setForm((f) => ({ ...f, guestReminderDelayMinutes: Number(e.target.value) || 5 }));
                setSaved(false);
              }}
              className={`${inputClasses} max-w-[10rem]`}
            />
            <p className="mt-1.5 text-xs text-navy-700/50">
              How long an unfinished recording/upload sits before a guest who opted in gets reminded.
            </p>
          </div>
        ) : null}
        <div className="border-t border-navy-950/10 pt-4">
          <Button type="button" variant="outline" onClick={handleSendRemindersNow} disabled={sendingReminders}>
            {sendingReminders ? <Loader2 className="animate-spin" size={16} /> : null}
            Send reminders now
          </Button>
          <p className="mt-1.5 text-xs text-navy-700/50">
            Triggers an immediate check for this event only, regardless of the On/Off setting above — useful for
            testing or catching up guests right before the event.
          </p>
          {reminderResult ? <p className="mt-2 text-xs font-medium text-navy-700/80">{reminderResult}</p> : null}
        </div>

        <div className="border-t border-navy-950/10 pt-4">
          <h3 className="font-display text-sm text-navy-950">Share-a-Memory Nudge</h3>
          <p className="mt-1 text-xs leading-relaxed text-navy-700/60">
            A separate, one-time push to guests who RSVP&rsquo;d &ldquo;coming&rdquo; or &ldquo;maybe&rdquo; but
            haven&rsquo;t shared a photo/video/message yet — sent once, a few days before the event, only to guests
            who opted in when RSVPing.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => {
                setForm((f) => ({ ...f, shareMemoryNudgeEnabled: false }));
                setSaved(false);
              }}
              className={`rounded-lg border px-4 py-2 text-sm font-medium transition-luxury duration-300 ${
                !form.shareMemoryNudgeEnabled
                  ? "border-gold-500 bg-gold-500/10 text-gold-700"
                  : "border-navy-950/15 text-navy-700/70 hover:border-navy-950/30"
              }`}
            >
              Off
            </button>
            <button
              type="button"
              onClick={() => {
                setForm((f) => ({ ...f, shareMemoryNudgeEnabled: true }));
                setSaved(false);
              }}
              className={`rounded-lg border px-4 py-2 text-sm font-medium transition-luxury duration-300 ${
                form.shareMemoryNudgeEnabled
                  ? "border-gold-500 bg-gold-500/10 text-gold-700"
                  : "border-navy-950/15 text-navy-700/70 hover:border-navy-950/30"
              }`}
            >
              On — nudge automatically
            </button>
          </div>
          {form.shareMemoryNudgeEnabled ? (
            <div className="mt-3">
              <label className={labelClasses}>Send this many days before the event</label>
              <input
                type="number"
                min={1}
                max={30}
                value={form.shareMemoryNudgeDaysBefore}
                onChange={(e) => {
                  setForm((f) => ({ ...f, shareMemoryNudgeDaysBefore: Number(e.target.value) || 1 }));
                  setSaved(false);
                }}
                className={`${inputClasses} max-w-[10rem]`}
              />
            </div>
          ) : null}
          <div className="mt-4">
            <Button type="button" variant="outline" onClick={handleSendMemoryNudgeNow} disabled={sendingNudge}>
              {sendingNudge ? <Loader2 className="animate-spin" size={16} /> : null}
              Send memory-nudge now
            </Button>
            {nudgeResult ? <p className="mt-2 text-xs font-medium text-navy-700/80">{nudgeResult}</p> : null}
          </div>
        </div>

        <div className="border-t border-navy-950/10 pt-4">
          <h3 className="font-display text-sm text-navy-950">Event Updates (Countdown &amp; New Content)</h3>
          <p className="mt-1 text-xs leading-relaxed text-navy-700/60">
            A third, separate push type — countdown milestones (7 days / 1 day / day-of, once each) and
            &ldquo;new photos/memories added&rdquo; digests (at most once a day). Only reaches guests who opted in
            via the &ldquo;Stay in the loop?&rdquo; prompt on their invite page — not tied to the two toggles above.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => {
                setForm((f) => ({ ...f, engagementNotificationsEnabled: false }));
                setSaved(false);
              }}
              className={`rounded-lg border px-4 py-2 text-sm font-medium transition-luxury duration-300 ${
                !form.engagementNotificationsEnabled
                  ? "border-gold-500 bg-gold-500/10 text-gold-700"
                  : "border-navy-950/15 text-navy-700/70 hover:border-navy-950/30"
              }`}
            >
              Off
            </button>
            <button
              type="button"
              onClick={() => {
                setForm((f) => ({ ...f, engagementNotificationsEnabled: true }));
                setSaved(false);
              }}
              className={`rounded-lg border px-4 py-2 text-sm font-medium transition-luxury duration-300 ${
                form.engagementNotificationsEnabled
                  ? "border-gold-500 bg-gold-500/10 text-gold-700"
                  : "border-navy-950/15 text-navy-700/70 hover:border-navy-950/30"
              }`}
            >
              On — send automatically
            </button>
          </div>
          <div className="mt-4">
            <Button type="button" variant="outline" onClick={handleSendEngagementNow} disabled={sendingEngagement}>
              {sendingEngagement ? <Loader2 className="animate-spin" size={16} /> : null}
              Send now
            </Button>
            {engagementResult ? <p className="mt-2 text-xs font-medium text-navy-700/80">{engagementResult}</p> : null}
          </div>
        </div>
      </section>

      <section id="storage" className="grid scroll-mt-24 gap-4 rounded-xl border border-navy-950/10 bg-white p-5">
        <h2 className="font-display text-lg text-navy-950">Storage</h2>
        <p className="text-xs leading-relaxed text-navy-700/60">
          How much space this event&rsquo;s Gallery, Timeline, Slideshow, and guest-uploaded photos/videos/audio are
          using, against its quota (5 GB unless changed here). Once it&rsquo;s full, new uploads — from guests and
          from the dashboard — are blocked until space is freed or the quota is raised. Items in the Recycle Bin still
          count until they&rsquo;re deleted forever.
        </p>
        {(() => {
          const quotaBytes = form.storageQuotaGb * 1024 * 1024 * 1024;
          const ratio = quotaBytes > 0 ? Math.min(1, storageUsedBytes / quotaBytes) : 0;
          const percent = Math.round(ratio * 100);
          return (
            <div>
              <div className="flex items-baseline justify-between text-sm">
                <span className="font-medium text-navy-950">{formatBytes(storageUsedBytes)} used</span>
                <span className="text-navy-700/60">of {form.storageQuotaGb} GB ({percent}%)</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-navy-950/10">
                <div
                  className={cn("h-full rounded-full transition-luxury duration-300", ratio >= 0.8 ? "bg-red-500" : "bg-gold-500")}
                  style={{ width: `${Math.max(2, percent)}%` }}
                />
              </div>
            </div>
          );
        })()}
        <div>
          <label className={labelClasses}>Storage quota (GB)</label>
          {canEditStorageQuota ? (
            <input
              type="number"
              min={1}
              max={1000}
              step={0.5}
              value={form.storageQuotaGb}
              onChange={(e) => {
                setForm((f) => ({ ...f, storageQuotaGb: Number(e.target.value) || 1 }));
                setSaved(false);
              }}
              className={`${inputClasses} max-w-[10rem]`}
            />
          ) : (
            <p className="mt-1.5 text-sm text-navy-950">{form.storageQuotaGb} GB</p>
          )}
          <p className="mt-1.5 text-xs text-navy-700/50">
            You&rsquo;ll get a notification (in-app + this shows here) once usage crosses 80% of this, and a warning
            across the dashboard from 90%.
            {canEditStorageQuota ? "" : " Need more space? Contact us to raise the limit."}
          </p>
        </div>
      </section>

      <section className="grid gap-4 rounded-xl border border-navy-950/10 bg-white p-5">
        <h2 className="font-display text-lg text-navy-950">Big Screen Display</h2>
        <p className="text-xs leading-relaxed text-navy-700/60">
          A chrome-free, full-screen slideshow of your Gallery, Timeline, and memories shared by
          relatives — no header, footer, or navigation, just the slides on a loop. Made for a TV
          or projector at the venue: open this link there, tap to begin, and it&rsquo;ll play on
          its own.
        </p>
        {origin ? (
          <div>
            <label className={labelClasses}>Big Screen Display Link</label>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                readOnly
                value={`${origin}/events/${event.slug}/display`}
                className={`${inputClasses} bg-navy-950/[0.02] text-navy-700/80`}
              />
              <Button type="button" variant="outline" onClick={copyDisplayLink}>
                {copiedDisplayLink ? <Check size={15} /> : <Copy size={15} />}
              </Button>
              <Button type="button" variant="outline" onClick={shareDisplayLinkViaWhatsApp}>
                <MessageCircle size={15} />
              </Button>
            </div>
          </div>
        ) : null}

        <div className="border-t border-navy-950/10 pt-4">
          <label className={labelClasses}>Highlight Reel (optional)</label>
          <p className="mt-1.5 text-xs leading-relaxed text-navy-700/60">
            Already combined the guest videos into one clip with an outside editor — name labels
            and all? Upload the finished file here and it&rsquo;ll play as its own slide on the
            Big Screen Display, right after the opening title card.
          </p>
          <div className="mt-3 flex items-center gap-4">
            {highlightReelUrl ? (
              <video
                src={highlightReelUrl}
                controls
                className="h-20 w-36 rounded-lg border border-navy-950/10 object-cover"
              />
            ) : (
              <div className="flex h-20 w-36 items-center justify-center rounded-lg border border-dashed border-navy-950/15 text-navy-700/30">
                <Film size={22} />
              </div>
            )}
            <div className="flex flex-col gap-2">
              <input
                ref={highlightReelInputRef}
                type="file"
                accept="video/mp4,video/quicktime"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && handleHighlightReelFile(e.target.files[0])}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={uploadingHighlightReel}
                onClick={() => highlightReelInputRef.current?.click()}
              >
                {uploadingHighlightReel ? (
                  <Loader2 className="animate-spin" size={14} />
                ) : (
                  <Upload size={14} />
                )}
                {highlightReelUrl ? "Replace" : "Upload"}
              </Button>
              {highlightReelUrl ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={uploadingHighlightReel}
                  onClick={handleRemoveHighlightReel}
                  className="text-red-600 hover:bg-red-50"
                >
                  <Trash2 size={14} /> Remove
                </Button>
              ) : null}
            </div>
          </div>
          <p className="mt-2 text-xs text-navy-700/50">MP4 or MOV, up to 250MB.</p>
          {highlightReelError ? <p className="text-sm text-red-600">{highlightReelError}</p> : null}
        </div>
      </section>

      <section className="grid gap-4 rounded-xl border border-navy-950/10 bg-white p-5">
        <h2 className="font-display text-lg text-navy-950">Custom CSS (Advanced)</h2>
        <p className="text-xs leading-relaxed text-navy-700/60">
          Fine-tune colors, spacing, or fonts on your public page with your own CSS.
          Deliberately CSS-only — no JavaScript or HTML — since this is a shared platform
          and script injection would put every guest who visits your page at risk. A few
          constructs are blocked outright for the same reason:{" "}
          <code className="rounded bg-navy-950/5 px-1 py-0.5">url(...)</code>,{" "}
          <code className="rounded bg-navy-950/5 px-1 py-0.5">@import</code>, and anything
          that looks like an embedded tag or script. Applies only to your own event page.
        </p>

        {aiCssConfigured ? (
          <div className="rounded-lg border border-dashed border-navy-950/15 bg-navy-950/[0.02] p-3">
            <label className={labelClasses}>Generate with AI (optional)</label>
            <p className="mt-1 text-xs text-navy-700/50">
              Describe a style change in plain language and AI will write the CSS for you —
              it&rsquo;s appended below for you to review before saving. Still CSS-only and
              still run through the same safety check above.
            </p>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input
                className={inputClasses}
                placeholder="e.g. make the section headings a bit larger and add more spacing"
                value={aiCssPrompt}
                onChange={(e) => setAiCssPrompt(e.target.value)}
                disabled={generatingCss}
              />
              <Button
                type="button"
                variant="outline"
                disabled={generatingCss || !aiCssPrompt.trim()}
                onClick={handleGenerateCss}
                className="shrink-0"
              >
                {generatingCss ? (
                  <Loader2 className="animate-spin" size={14} />
                ) : (
                  <Sparkles size={14} />
                )}
                Generate
              </Button>
            </div>
            {aiCssQuota ? (
              <p className="mt-1.5 text-xs text-navy-700/50">
                {aiCssRemaining} of {aiCssQuota.limit} AI generations remaining for this event.
              </p>
            ) : null}
            {aiCssGenError ? <p className="mt-1.5 text-sm text-red-600">{aiCssGenError}</p> : null}
          </div>
        ) : (
          <p className="text-xs text-navy-700/40">
            AI-assisted generation isn&rsquo;t configured — add OPENAI_API_KEY to enable it.
            You can still hand-write CSS below.
          </p>
        )}

        <textarea
          className={`${inputClasses} min-h-[140px] resize-y font-mono text-xs`}
          placeholder={".hero-title {\n  letter-spacing: 0.05em;\n}"}
          value={form.customCss}
          onChange={(e) => {
            set("customCss", e.target.value);
            setCustomCssError(null);
          }}
        />
        {customCssError ? <p className="text-sm text-red-600">{customCssError}</p> : null}
      </section>

      {error ? (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      ) : null}

      {/*
        Pinned above the admin bottom tab bar on phones — this form is
        ~14 screens tall there, and Save used to exist only at the very
        end of it. Back to a normal inline row from md up.
      */}
      <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 -mx-4 flex items-center gap-3 border-t border-navy-950/10 bg-ivory-100/95 px-4 py-3 backdrop-blur md:static md:mx-0 md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
        <Button type="submit" size="lg" disabled={saving} className="w-full sm:w-auto">
          {saving ? (
            <>
              <Loader2 className="animate-spin" size={16} /> Saving...
            </>
          ) : (
            <>
              <Save size={16} /> Save Changes
            </>
          )}
        </Button>
        {saved ? <span className="text-sm text-green-700">Saved.</span> : null}
      </div>
      </form>

      {wedding ? null : (
        <aside className="hidden lg:sticky lg:top-6 lg:block">
          <EventSettingsPreview data={previewData} />
        </aside>
      )}
    </div>
  );
}
