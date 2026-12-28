export type MarketingPostStatus = "idea" | "production_approved" | "ready" | "approved" | "scheduled" | "published" | "failed" | "rejected";

export interface MarketingSettings {
  enabled: boolean;
  monthly_budget_inr: number;
  inr_per_usd: number;
  instagram_per_week: number;
  linkedin_per_week: number;
  content_focus: string | null;
}

export interface MarketingMedia {
  type: "image" | "video" | "document";
  asset_id: string;
  url?: string;
  alt?: string;
}

/** One post on one channel, as public.marketing_dashboard() returns it. */
export interface MarketingPost {
  id: string;
  channel: "instagram" | "linkedin";
  format: "reel" | "carousel" | "image" | "text" | "document" | "video";
  title: string;
  angle: string;
  language: string;
  hook: string;
  script: string[];
  storyboard: string[];
  caption: string;
  hashtags: string[];
  media: MarketingMedia[];
  destination_url: string;
  claims: { claim: string; url: string; quote: string }[];
  scheduled_at: string;
  requires_paid_production: boolean;
  status: MarketingPostStatus;
  rejection_note: string | null;
  last_error: string | null;
  fingerprint: string;
  production_fingerprint: string;
  estimate_inr: number;
  discovery_name: string | null;
  buffer_post_id: string | null;
  external_url: string | null;
  costs: { provider: string; item: string; quantity: number; unit: string; unit_cost_usd: number; price_source: string }[];
  metrics: Record<string, number> | null;
}

export interface MarketingDiscovery {
  id: string;
  discovery_type: "page" | "feature";
  name: string;
  page_url: string | null;
  description: string;
  change_status: "baseline" | "new" | "updated" | "unchanged" | "removed";
  deployment_status: "verified_live" | "unverified" | "removed";
  content_status: "none" | "drafted" | "promoted" | "ignored";
  marketing_priority: number;
  last_modified_at: string;
  last_promoted_at: string | null;
}

export interface MarketingReport {
  week_start: string;
  report_type: "discovery" | "performance" | "seo";
  summary: string;
  data: Record<string, unknown>;
  updated_at: string;
}

export interface MarketingDashboard {
  settings: MarketingSettings;
  committed_inr: number;
  spent_inr: number;
  posts: MarketingPost[];
  discoveries: MarketingDiscovery[];
  reports: MarketingReport[];
}
