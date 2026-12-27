"use client";

import { forwardRef, useEffect, useImperativeHandle, useState } from "react";
import { ExternalLink, ImageIcon, Loader2, Mail, RotateCcw, Sparkles } from "lucide-react";

import {
  CAMPAIGN_HEADLINE_MAX,
  CAMPAIGN_SUBLINE_MAX,
  NETWORK_TEXT_MAX,
  captionFromEmail,
  defaultCampaignCard,
  type CampaignSocialPost,
  type SocialAccountView,
  type SocialProvider,
} from "@/lib/mailer/social";
import { COPY_TONES, type CopyTone } from "@/lib/mailer/ai-social-tones";
import { useMailerNav } from "@/features/mailer/mailer-nav";
import { useMailerStatus } from "@/features/mailer/mailer-provider";
import { namesOf } from "@/lib/mailer/ai-names";
import {
  createCampaignImageUploadAction,
  loadCampaignSocialAction,
  publishCampaignSocialAction,
  saveCampaignSocialAction,
} from "@/features/mailer/social-actions";
import { canvasToJpeg, drawEmail, instagramFrame, linkedinFrame } from "@/features/mailer/email-snapshot";
import { generateCampaignSocialCopyAction } from "@/features/mailer/ai-actions";
import { Card, ErrorText, Field, inputClasses, secondaryButton } from "@/features/mailer/components/ui";
import { Hashtags, InstagramPreview, LinkedInPreview, NETWORK_ACCENT, NetworkLogo } from "@/features/mailer/components/social-previews";
import { cn } from "@/lib/utils";

/**
 * Campaign editor → "Also share on": the campaign as a public LinkedIn post
 * and/or Instagram post, sent together with the email. By default the post is
 * the email itself — a picture of it (made in the browser, email-snapshot.ts)
 * and its text as the caption, greeting left out; or a simple card (headline +
 * line, brand colours). Each network's text can be edited, with Write with AI. The editor drives it through the handle:
 * it asks what's selected and what's missing before sending, has the post
 * saved (cards drawn) before the email goes, and has it posted after.
 */

const NETWORKS: SocialProvider[] = ["linkedin", "instagram"];
const LABEL: Record<SocialProvider, string> = { linkedin: "LinkedIn", instagram: "Instagram" };

export interface CampaignSocialHandle {
  /** Networks to post to with this send (on, connected, not posted yet). */
  selected(): SocialProvider[];
  /** Why it can't go out as it is (null = fine). */
  blocker(): string | null;
  /** Who it posts as, for the confirm dialog. */
  accountName(n: SocialProvider): string | null;
  /** Saves the card text and captions and draws the cards (before the email goes). */
  prepare(campaignId: string): Promise<string | null>;
  /** Posts to the selected networks; returns an error message, or null when all went out. */
  publish(campaignId: string): Promise<string | null>;
}

interface Props {
  live: boolean;
  campaignId: string | undefined;
  kind: string;
  subject: string;
  /** The email's message as plain text, tokens filled in for the public ("Dear friends"). */
  message: string;
  /** The whole email as it goes out (public token values) — what the picture is made from at send time. */
  emailHtml: () => string;
  /** The same, as it stands while editing — drawn (after a pause) for the preview. */
  previewHtml: string;
  companyName: string;
}

type ImageSource = "email" | "card";
type Pictures = Partial<Record<SocialProvider, string>>;

export const CampaignSocialPanel = forwardRef<CampaignSocialHandle, Props>(function CampaignSocialPanel(
  { live, campaignId, kind, subject, message, emailHtml, previewHtml, companyName },
  ref,
) {
  const navigate = useMailerNav();
  const [accounts, setAccounts] = useState<SocialAccountView[] | null>(null);
  const [post, setPost] = useState<CampaignSocialPost | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [on, setOn] = useState<Record<SocialProvider, boolean>>({ linkedin: false, instagram: false });
  const [tab, setTab] = useState<SocialProvider>("linkedin");
  const [headline, setHeadline] = useState(() => defaultCampaignCard(kind, subject).headline);
  const [subline, setSubline] = useState(() => defaultCampaignCard(kind, subject).subline);
  const [source, setSource] = useState<ImageSource>("email");
  // The text follows the email until it's edited here.
  const [captions, setCaptions] = useState<Record<SocialProvider, string>>(() => ({
    linkedin: captionFromEmail(message, kind, "linkedin"),
    instagram: captionFromEmail(message, kind, "instagram"),
  }));
  const [edited, setEdited] = useState<Record<SocialProvider, boolean>>({ linkedin: false, instagram: false });
  const [drawing, setDrawing] = useState(false);
  /** Pictures of the email made in this visit, shown before they're saved (blob: URLs). */
  const [shots, setShots] = useState<Pictures>({});

  useEffect(() => {
    setCaptions((c) => ({
      linkedin: edited.linkedin ? c.linkedin : captionFromEmail(message, kind, "linkedin"),
      instagram: edited.instagram ? c.instagram : captionFromEmail(message, kind, "instagram"),
    }));
  }, [message, kind, edited.linkedin, edited.instagram]);

  useEffect(() => () => Object.values(shots).forEach((u) => u && URL.revokeObjectURL(u)), [shots]);

  // The preview shows the email as a picture as soon as a network is on — made again a moment after each change.
  const [previewing, setPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const wantPreview = live && source === "email" && Boolean(previewHtml) && (on.linkedin || on.instagram);
  useEffect(() => {
    if (!wantPreview) return;
    let stale = false;
    const timer = setTimeout(() => {
      setPreviewing(true);
      emailPictures(previewHtml)
        .then((blobs) => {
          if (stale) return;
          setShots(Object.fromEntries(NETWORKS.map((n) => [n, URL.createObjectURL(blobs[n])])));
          setPreviewError(null);
        })
        .catch((e: unknown) => {
          if (!stale) setPreviewError(e instanceof Error ? e.message : "The picture of the email couldn't be made.");
        })
        .finally(() => {
          if (!stale) setPreviewing(false);
        });
    }, 600);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [wantPreview, previewHtml]);

  const setCaption = (n: SocialProvider, text: string) => {
    setCaptions((c) => ({ ...c, [n]: text }));
    setEdited((e) => ({ ...e, [n]: true }));
  };

  // Accounts, and the campaign's saved post when it has one.
  useEffect(() => {
    if (!live) return;
    let stale = false;
    void loadCampaignSocialAction({ campaignId: campaignId ?? null }).then((r) => {
      if (stale) return;
      if (!r.success) {
        setLoadError(r.error);
        setAccounts([]);
        return;
      }
      setAccounts(r.data.accounts);
      const saved = r.data.post;
      if (saved) {
        setPost(saved);
        setHeadline(saved.headline);
        setSubline(saved.subline);
        setSource(saved.imageSource ?? "card");
        setCaptions((c) => ({ linkedin: saved.captions.linkedin ?? c.linkedin, instagram: saved.captions.instagram ?? c.instagram }));
        // A saved text that is just the email's own keeps following the email.
        setEdited({
          linkedin: saved.captions.linkedin !== undefined && saved.captions.linkedin !== captionFromEmail(message, kind, "linkedin"),
          instagram: saved.captions.instagram !== undefined && saved.captions.instagram !== captionFromEmail(message, kind, "instagram"),
        });
      }
    });
    return () => {
      stale = true;
    };
    // Load once per campaign — later saves update `post` directly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, campaignId ? "saved" : "new"]);

  const account = (n: SocialProvider) => accounts?.find((a) => a.provider === n) ?? null;
  const posted = (n: SocialProvider) => post?.targets?.[n]?.status === "posted";
  const available = (n: SocialProvider) => Boolean(account(n)?.connected) && !posted(n);
  const selected = NETWORKS.filter((n) => on[n] && available(n));

  function blocker(): string | null {
    if (selected.length === 0) return null;
    if (source === "card" && !headline.trim()) return "Add a headline for the card.";
    for (const n of selected) {
      const text = captions[n].trim();
      if (!text) return `Write the ${LABEL[n]} text.`;
      if (text.length > NETWORK_TEXT_MAX[n]) return `The ${LABEL[n]} text is over ${NETWORK_TEXT_MAX[n].toLocaleString("en-IN")} characters.`;
      if (/\{\{\s*[\w.]+\s*\}\}/.test(text)) return `The ${LABEL[n]} text has a {{token}} — a public post has no one to fill it in for.`;
    }
    return null;
  }

  /** Pictures of the email (wide-ish for LinkedIn, 4:5 for Instagram), uploaded straight to Storage. */
  async function uploadEmailPictures(id: string, networks: SocialProvider[]): Promise<Pictures> {
    const blobs = await emailPictures(emailHtml());
    setShots(Object.fromEntries(NETWORKS.map((n) => [n, URL.createObjectURL(blobs[n])])));
    const urls: Pictures = {};
    for (const n of networks) {
      const r = await createCampaignImageUploadAction({ campaignId: id, network: n, size: blobs[n].size });
      if (!r.success) throw new Error(r.error);
      const res = await fetch(r.data.signedUrl, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: blobs[n] });
      if (!res.ok) throw new Error("The picture of the email couldn't be uploaded — please try again.");
      urls[n] = r.data.publicUrl;
    }
    return urls;
  }

  /** Saves the text and the pictures. In email mode the picture is always made again, so it's the email as it is now. */
  async function save(id: string, networks: SocialProvider[] = selected): Promise<string | null> {
    let emailImages: Pictures | undefined;
    if (source === "email") {
      try {
        emailImages = await uploadEmailPictures(id, networks.filter((n) => !posted(n)));
      } catch (e) {
        return e instanceof Error ? e.message : "The picture of the email couldn't be made.";
      }
    }
    const r = await saveCampaignSocialAction({ campaignId: id, headline, subline, captions, imageSource: source, emailImages });
    if (!r.success) return r.error;
    setPost(r.data);
    return null;
  }

  useImperativeHandle(ref, () => ({
    selected: () => selected,
    blocker,
    accountName: (n) => account(n)?.name ?? null,
    prepare: async (id) => (selected.length ? save(id) : null),
    publish: async (id) => {
      if (!selected.length) return null;
      const r = await publishCampaignSocialAction({ campaignId: id, networks: selected });
      if (!r.success) return r.error;
      const failed = selected.filter((n) => r.data.targets[n]?.status !== "posted");
      return failed.length ? failed.map((n) => `${LABEL[n]}: ${r.data.targets[n]?.error ?? "not posted"}`).join(" · ") : null;
    },
  }));

  /** "Make picture(s)": the campaign needs saving first (the pictures are stored with it). */
  async function drawCards() {
    if (!campaignId) return setError("Save the campaign as a draft first (Save draft above), then make the pictures.");
    setDrawing(true);
    setError(null);
    const message = await save(campaignId, NETWORKS);
    setDrawing(false);
    if (message) setError(message);
  }

  if (!live) {
    return (
      <Card>
        <p className="font-medium text-navy-950">Also share on LinkedIn / Instagram</p>
        <p className="mt-1 text-sm text-navy-700/65">Works in live mode — it posts to your real accounts.</p>
      </Card>
    );
  }

  const savedSource: ImageSource = post?.imageSource ?? "card";
  const image = (n: SocialProvider) => (source === "email" ? (shots[n] ?? (savedSource === "email" ? post?.images?.[n] : null)) : savedSource === "card" ? post?.images?.[n] : null) ?? null;
  const cardChanged = Boolean(post) && (savedSource !== "card" || post!.headline !== headline.trim() || post!.subline !== subline.trim());
  const hasPicture = NETWORKS.some((n) => image(n));

  return (
    <Card className="space-y-4">
      <div>
        <p className="font-medium text-navy-950">Also share on</p>
        <p className="mt-0.5 text-sm text-navy-700/60">Post this campaign publicly when you send it — the same email, as a picture with its text.</p>
      </div>

      {accounts === null ? (
        <p className="flex items-center gap-2 text-sm text-navy-700/60">
          <Loader2 size={14} className="animate-spin" /> Checking your accounts…
        </p>
      ) : (
        <div className="flex flex-wrap gap-3">
          {NETWORKS.map((n) => {
            const acc = account(n);
            const checked = on[n] && available(n);
            return (
              <div key={n} className="flex items-center gap-2">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  disabled={!available(n)}
                  onClick={() => {
                    setOn((o) => ({ ...o, [n]: !o[n] }));
                    if (!on[n]) setTab(n);
                  }}
                  className={cn(
                    "flex items-center gap-2 rounded-full border-2 py-1.5 pl-2 pr-4 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-45",
                    checked ? "bg-white text-navy-950" : "border-navy-950/[0.08] bg-navy-950/[0.03] text-navy-800",
                  )}
                  style={checked ? { borderColor: NETWORK_ACCENT[n] } : undefined}
                >
                  <NetworkLogo n={n} size={22} /> {LABEL[n]}
                </button>
                {posted(n) ? (
                  post?.targets?.[n]?.url ? (
                    <a href={post.targets[n]!.url!} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-emerald-700 underline">
                      Posted <ExternalLink size={11} />
                    </a>
                  ) : (
                    <span className="text-xs text-emerald-700">Posted</span>
                  )
                ) : !acc?.connected ? (
                  <button type="button" className="text-xs font-medium text-navy-950 underline underline-offset-2" onClick={() => navigate({ name: n })}>
                    {acc?.configured ? "Connect" : "Set up"}
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
      <ErrorText>{loadError ?? error}</ErrorText>

      {selected.length > 0 ? (
        <div className="@container space-y-4 border-t border-navy-950/[0.06] pt-4">
          {/* What the picture is */}
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Picture">
            {(
              [
                ["email", "The email itself", Mail],
                ["card", "A simple card", ImageIcon],
              ] as const
            ).map(([value, label, Icon]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={source === value}
                onClick={() => setSource(value)}
                className={cn(
                  "flex items-center gap-2 rounded-xl border-2 px-3 py-2 text-sm font-medium transition",
                  source === value ? "border-navy-950 bg-white text-navy-950" : "border-navy-950/[0.08] bg-navy-950/[0.03] text-navy-700",
                )}
              >
                <Icon size={15} /> {label}
              </button>
            ))}
          </div>

          {source === "card" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Card headline" htmlFor="cs-headline">
              <input id="cs-headline" className={inputClasses} value={headline} maxLength={CAMPAIGN_HEADLINE_MAX} onChange={(e) => setHeadline(e.target.value)} />
            </Field>
            <Field label="Card line" hint="(optional)" htmlFor="cs-subline">
              <input id="cs-subline" className={inputClasses} value={subline} maxLength={CAMPAIGN_SUBLINE_MAX} onChange={(e) => setSubline(e.target.value)} />
            </Field>
          </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={secondaryButton} disabled={drawing} onClick={() => void drawCards()}>
              {drawing ? <Loader2 size={15} className="animate-spin" /> : hasPicture ? <RotateCcw size={15} /> : <ImageIcon size={15} />}
              {source === "email" ? (hasPicture ? "Update picture" : "Show picture") : hasPicture ? "Update cards" : "Make cards"}
            </button>
            <span className="text-xs text-navy-700/60">
              {source === "email"
                ? "A picture of this email (\u201cDear friends\u201d in place of names) — made again when you send, so it's always the latest. Instagram gets it on a tall 4:5 frame."
                : !hasPicture
                  ? "Brand colours and logo from Brand Settings. Made automatically when you send, too."
                  : cardChanged
                    ? "The text changed — the cards are updated when you send (or click Update cards to see them now)."
                    : "LinkedIn gets a wide card, Instagram a tall one."}
            </span>
          </div>

          {/* One tab per selected network */}
          <div className="flex gap-2 border-b border-navy-950/[0.08]">
            {selected.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setTab(n)}
                className={cn("-mb-px flex items-center gap-2 border-b-[3px] px-3 py-2 text-sm", tab === n ? "font-semibold text-navy-950" : "border-transparent text-navy-700/60")}
                style={tab === n ? { borderColor: NETWORK_ACCENT[n] } : undefined}
              >
                <NetworkLogo n={n} size={20} /> {LABEL[n]}
              </button>
            ))}
          </div>

          {selected.includes(tab) ? (
            <div className="grid gap-4 @2xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
              <div className="space-y-3">
                <div>
                  <div className="mb-1.5 flex items-baseline justify-between gap-2">
                    <label htmlFor="cs-text" className="text-xs font-medium text-navy-700/75">
                      {tab === "linkedin" ? "Post text" : "Caption"}
                    </label>
                    <span className={cn("text-xs", captions[tab].length > NETWORK_TEXT_MAX[tab] ? "text-red-600" : "text-navy-700/55")}>
                      {captions[tab].length.toLocaleString("en-IN")} / {NETWORK_TEXT_MAX[tab].toLocaleString("en-IN")}
                    </span>
                  </div>
                  <textarea id="cs-text" rows={8} className={inputClasses} value={captions[tab]} onChange={(e) => setCaption(tab, e.target.value)} />
                  <p className="mt-1 text-xs text-navy-700/55">
                    {edited[tab] ? (
                      <button
                        type="button"
                        className="font-medium text-navy-950 underline underline-offset-2"
                        onClick={() => {
                          setEdited((e) => ({ ...e, [tab]: false }));
                          setCaptions((c) => ({ ...c, [tab]: captionFromEmail(message, kind, tab) }));
                        }}
                      >
                        Use the email&rsquo;s text again
                      </button>
                    ) : (
                      "The email\u2019s text, without the greeting — it follows the email until you change it here."
                    )}
                  </p>
                </div>
                <Hashtags text={captions[tab]} onText={(t) => setCaption(tab, t)} />
                <AiWrite
                  platform={tab}
                  current={captions[tab]}
                  input={{ kind, subject, message, headline, subline, companyName }}
                  onText={(t) => setCaption(tab, t)}
                  onError={setError}
                />
              </div>
              <div className="rounded-2xl bg-[#f3f2ef] p-3">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-navy-700/55">Preview</p>
                {source === "email" && (previewing || previewError) ? (
                  <p className={cn("mb-2 flex items-center gap-1.5 text-xs", previewError ? "text-red-700" : "text-navy-700/60")}>
                    {previewError ?? (
                      <>
                        <Loader2 size={12} className="animate-spin" /> Making the picture of the email…
                      </>
                    )}
                  </p>
                ) : null}
                {tab === "linkedin" ? (
                  <LinkedInPreview
                    text={captions.linkedin}
                    image={image("linkedin")}
                    author={account("linkedin")?.name ?? (companyName || "Your profile")}
                    natural={source === "email"}
                  />
                ) : (
                  <InstagramPreview text={captions.instagram} image={image("instagram")} handle={account("instagram")?.name ?? "your_account"} />
                )}
              </div>
            </div>
          ) : null}
          <p className="text-xs text-navy-700/55">Public posts go out right after the email. They can&rsquo;t be taken back from here — delete them on LinkedIn/Instagram if needed.</p>
        </div>
      ) : null}
    </Card>
  );
});

/**
 * Campaign page: how the campaign's LinkedIn / Instagram posts went — a link
 * when posted, the reason and "Try again" when it failed. Nothing shows when
 * the campaign wasn't shared.
 */
export function CampaignSocialStatus({ campaignId }: { campaignId: string }) {
  const [post, setPost] = useState<CampaignSocialPost | null>(null);
  const [retrying, setRetrying] = useState<SocialProvider | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    void loadCampaignSocialAction({ campaignId }).then((r) => {
      if (!stale && r.success) setPost(r.data.post);
    });
    return () => {
      stale = true;
    };
  }, [campaignId]);

  const tried = NETWORKS.filter((n) => post?.targets?.[n]);
  if (!post || tried.length === 0) return null;

  async function retry(n: SocialProvider) {
    setRetrying(n);
    setError(null);
    const r = await publishCampaignSocialAction({ campaignId, networks: [n] });
    setRetrying(null);
    if (!r.success) return setError(r.error);
    setPost(r.data);
  }

  return (
    <Card className="space-y-2">
      <p className="font-medium text-navy-950">Shared on</p>
      {tried.map((n) => {
        const t = post.targets[n]!;
        return (
          <div key={n} className="flex flex-wrap items-center gap-2 text-sm">
            <NetworkLogo n={n} size={22} />
            <span className="font-medium text-navy-950">{LABEL[n]}</span>
            {t.status === "posted" ? (
              t.url ? (
                <a href={t.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-emerald-700 underline">
                  Posted — view <ExternalLink size={12} />
                </a>
              ) : (
                <span className="text-emerald-700">Posted</span>
              )
            ) : t.status === "posting" ? (
              <span className="text-navy-700/60">Posting…</span>
            ) : (
              <>
                <span className="text-red-700">Not posted: {t.error ?? "something went wrong"}</span>
                <button type="button" className={secondaryButton} disabled={retrying !== null} onClick={() => void retry(n)}>
                  {retrying === n ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />} Try again
                </button>
              </>
            )}
          </div>
        );
      })}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

function AiWrite({
  platform,
  current,
  input,
  onText,
  onError,
}: {
  platform: SocialProvider;
  current: string;
  input: { kind: string; subject: string; message: string; headline: string; subline: string; companyName: string };
  onText: (t: string) => void;
  onError: (e: string | null) => void;
}) {
  const [tone, setTone] = useState<CopyTone>(platform === "instagram" ? "warm" : "professional");
  const { data } = useMailerStatus();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function write() {
    setBusy(true);
    onError(null);
    const r = await generateCampaignSocialCopyAction({ platform, ...input, tone, instruction: note, current, people: namesOf(data?.contacts ?? []) });
    setBusy(false);
    if (!r.success) return onError(r.error);
    onText(r.data.text);
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#ffd9cf] bg-[#fff8f5] px-3 py-2.5">
      <button
        type="button"
        disabled={busy}
        onClick={() => void write()}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#b4432f] hover:underline disabled:opacity-60"
      >
        {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} {current.trim() ? "Rewrite with AI" : "Write with AI"}
      </button>
      <input
        aria-label="Anything to add for the AI?"
        className="min-w-[120px] flex-1 border-0 bg-transparent px-1 text-sm text-navy-800 placeholder:text-navy-700/40 focus:outline-none"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Optional note, e.g. mention our new office"
        maxLength={500}
      />
      <select aria-label="Tone" className="border-0 bg-transparent text-sm text-[#b4432f] focus:outline-none" value={tone} onChange={(e) => setTone(e.target.value as CopyTone)}>
        {COPY_TONES.map((t) => (
          <option key={t.tone} value={t.tone}>
            {t.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** The email drawn as a picture: as it is (at most 1:2.5) for LinkedIn, on a 4:5 frame for Instagram. */
async function emailPictures(html: string): Promise<Record<SocialProvider, Blob>> {
  const email = await drawEmail(html);
  return {
    linkedin: await canvasToJpeg(linkedinFrame(email)),
    instagram: await canvasToJpeg(instagramFrame(email)),
  };
}
