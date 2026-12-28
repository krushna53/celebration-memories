export type ReelStyle = "laptop" | "phone";
export type ReelStatus = "queued" | "rendering" | "review" | "approved" | "scheduled" | "rejected" | "failed";
export type ReelProvider = "photo" | "runway" | "kling" | "veo" | "xai";
export type ReelLanguage = "English" | "Hinglish";
export type ReelCamera = "push" | "drift" | "close";
/** Keys of lib/reel-music.ts whose tracks come from FreePD (public domain). */
export type ReelMusic = "cinematic" | "celebration" | "none";
export type SceneId = "hook" | "reveal" | "showcase" | "end";

/** A part of the design page the worker really found, on both layouts. */
export interface PageSection {
  id: string;
  kind: string;
  label: string;
}

export interface ReelBeat {
  section: string;
  line: string;
}

export interface ReelScene {
  id: SceneId;
  /** Spoken and shown as the subtitle. The showcase scene has one line per section instead. */
  line: string;
  beats?: ReelBeat[];
  /** photo: our still, moved by the camera. ai: the same still brought to life by the provider. */
  source: "photo" | "ai";
  /** Raise it to buy a fresh AI clip for this scene only. */
  take: number;
}

export interface Storyboard {
  style: ReelStyle;
  language: ReelLanguage;
  /** Key of REEL_PLATES: the person, room and device. */
  plate: string;
  camera: ReelCamera;
  hook: string;
  cta: string;
  /** Whole video, cover included. Each scene's share follows from how long its line takes to say. */
  seconds: number;
  music: ReelMusic;
  scenes: ReelScene[];
}

export interface ReelCheck {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
  /** A failed blocking check stops approval; the others only lower the score. */
  blocking: boolean;
}

export interface TemplateReelSettings {
  provider: ReelProvider;
  model: string | null;
  quality: "720p" | "1080p";
  seconds: number;
  language: ReelLanguage;
  voice: "none" | "openai" | "elevenlabs";
  voice_id: string | null;
  monthly_reel_limit: number;
  monthly_budget_inr: number;
}

export interface TemplateReelVersion {
  id: string;
  template_id: string;
  version: number;
  name: string;
  preview_path: string;
  config: { bride: string; groom: string; image: string; description?: string; [key: string]: unknown };
  config_hash: string;
  created_at: string;
}

export interface TemplateReel {
  id: string;
  version_id: string;
  style: ReelStyle;
  take: number;
  status: ReelStatus;
  storyboard: Storyboard | null;
  caption: string;
  hashtags: string[];
  provider: ReelProvider;
  seconds: number | null;
  shots: { id: string; label: string; layout: "desktop" | "mobile"; url: string | null }[];
  checks: ReelCheck[];
  qa_score: number | null;
  error: string | null;
  review_note: string | null;
  created_at: string;
  video_url: string | null;
  cover_url: string | null;
  spent_inr: number;
  /** From the Marketing Manager once scheduled. */
  post: { status: string; scheduled_at: string; external_url: string | null; last_error: string | null } | null;
}

export interface ReelDesign {
  template_id: string;
  name: string;
  preview_path: string;
  image: string;
  /** new: never approved · changed: the catalogue entry differs from the last version · current */
  state: "new" | "changed" | "current";
}

export interface TemplateReelDashboard {
  settings: TemplateReelSettings;
  designs: ReelDesign[];
  versions: TemplateReelVersion[];
  reels: TemplateReel[];
  month: { reels: number; spent_inr: number };
  inr_per_usd: number;
  /** Paused: approved posts wait and are not sent to Buffer. */
  marketing_on: boolean;
}
