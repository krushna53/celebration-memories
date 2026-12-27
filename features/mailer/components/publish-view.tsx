"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, ExternalLink, ImageIcon, Loader2, Send, Sparkles } from "lucide-react";

import type { MailerSender } from "@/types/mailer";
import { NETWORK_TEXT_MAX, captionFor, imageFor, type SocialPost, type SocialProvider } from "@/lib/mailer/social";
import { automationSettingsOf, todayIn } from "@/lib/mailer/automations";
import { defaultAnnouncementSchedule } from "@/lib/mailer/announcements";
import { resolveAudience } from "@/lib/mailer/audience";
import { namesOf } from "@/lib/mailer/ai-names";
import { COPY_TONES, type CopyTone } from "@/lib/mailer/ai-social-tones";
import { useMailer } from "@/features/mailer/mailer-provider";
import { useMailerNav } from "@/features/mailer/mailer-nav";
import {
  loadSocialAction,
  publishSocialPostAction,
  redrawSocialCardAction,
  updateSocialCaptionsAction,
  type SocialPageData,
} from "@/features/mailer/social-actions";
import { generateCelebrationCopyAction } from "@/features/mailer/ai-actions";
import { LeftOutNote } from "@/features/mailer/components/left-out-note";
import { EmailPreview } from "@/features/mailer/components/email-preview";
import { Card, ErrorText, Field, Modal, inputClasses, primaryButton, secondaryButton } from "@/features/mailer/components/ui";
import { cn } from "@/lib/utils";
import { Hashtags, InstagramPreview, LinkedInPreview, NetworkLogo } from "@/features/mailer/components/social-previews";

/**
 * Event Mailer → Publish ("Share a celebration"): one birthday / work
 * anniversary to LinkedIn, Instagram and Email on a single page — pick the
 * platforms, adjust each platform's own version (with "Rewrite with AI"),
 * then publish.
 *
 * LinkedIn and Instagram reuse the Social posts draft for that day (its card
 * image, and a separate text per network); Email is sent as a normal Mailer
 * campaign, so unsubscribe, Email Settings and campaign results all work as
 * usual. Nothing goes out until the admin confirms.
 */

type Network = "linkedin" | "instagram" | "email";
const NETWORKS: Network[] = ["linkedin", "instagram", "email"];
const LABEL: Record<Network, string> = {
  linkedin: "LinkedIn",
  instagram: "Instagram",
  email: "Email",
};
const ACCENT: Record<Network, string> = {
  linkedin: "#0a66c2",
  instagram: "#d62976",
  email: "#1e1b4b",
};
const CORAL = "#ff6b57";

interface EmailDraft {
  subject: string;
  preheader: string;
  body: string;
  ctaLabel: string;
  ctaUrl: string;
  /** An EmailTo ("celebrants" | "team" | "everyone"), otherwise a list id. */
  audience: string;
}

/**
 * Who the email goes to (it also decides how it's written):
 *   celebrants  only the people being celebrated — a personal wish to them
 *   everyone    every subscribed contact, them included
 *   team        every subscribed contact except them — an announcement
 */
type EmailTo = "celebrants" | "team" | "everyone";

/** How to write for an audience: a list may include the people celebrated, so it's written for everyone. */
function emailToOf(audience: string): EmailTo {
  return audience === "celebrants" || audience === "team" ? audience : "everyone";
}

interface Outcome {
  network: Network;
  ok: boolean;
  text: string;
  url?: string | null;
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}`;
}

function firstNames(names: string[]): string {
  return joinNames(names.map((n) => n.split(" ")[0] ?? n));
}

/** The starting text for an email to `audience` (default: a personal wish to the people celebrated). */
function defaultEmail(post: SocialPost, company: string, audience: string = "celebrants"): EmailDraft {
  const names = joinNames(post.celebrantNames);
  const first = firstNames(post.celebrantNames);
  const distinctYears = [...new Set(post.years.filter((y) => y > 0))];
  const years = distinctYears.join(" & ");
  const yearsWord = `${years} year${years === "1" ? "" : "s"}`;
  const at = company || "us";
  const to = emailToOf(audience);
  const base = { ctaLabel: "", ctaUrl: "", audience };

  if (post.kind === "birthday") {
    if (to === "celebrants") {
      return {
        ...base,
        subject: `Happy birthday, {{first_name}}! 🎂`,
        preheader: `Wishing you a wonderful year ahead, from all of us at ${at}.`,
        body: `Hi {{first_name}},\n\nHappy birthday! 🎂 Wishing you a wonderful year ahead, full of joy, good health and success.\n\nThank you for everything you bring to the team.\n\n{{sender_name}}`,
      };
    }
    if (to === "everyone") {
      return {
        ...base,
        subject: `Happy birthday, ${first}! 🎂`,
        preheader: `Join us in wishing ${names} a wonderful year ahead.`,
        body: `Hi {{first_name}},\n\nToday is ${names}'s birthday! 🎂 Happy birthday, ${first} — wishing you a wonderful year ahead.\n\nEveryone, please join us in sending your wishes!\n\n{{sender_name}}`,
      };
    }
    return {
      ...base,
      subject: `Happy birthday, ${first}! 🎂`,
      preheader: `Join us in wishing ${names} a wonderful year ahead.`,
      body: `Hi {{first_name}},\n\nToday is ${names}'s birthday! Please join us in wishing them a wonderful year ahead.\n\n{{sender_name}}`,
    };
  }

  if (to === "celebrants") {
    return {
      ...base,
      subject: `Happy work anniversary, {{first_name}}! 🎉`,
      preheader: distinctYears.length === 1 ? `Thank you for ${yearsWord} with ${at}.` : `Thank you for all your years with ${at}.`,
      body:
        distinctYears.length === 1
          ? `Hi {{first_name}},\n\nHappy work anniversary! 🎉 Today you complete ${yearsWord} with ${at}. Thank you for all your hard work and everything you bring to the team.\n\nHere's to many more years together!\n\n{{sender_name}}`
          : `Hi {{first_name}},\n\nHappy work anniversary! 🎉 Thank you for all your hard work and everything you bring to the team.\n\nHere's to many more years together!\n\n{{sender_name}}`,
    };
  }
  if (to === "everyone") {
    return {
      ...base,
      subject: `Happy work anniversary, ${first}! 🎉`,
      preheader: `${names} completes ${yearsWord} with ${at} today.`,
      body: `Hi {{first_name}},\n\nToday ${names} completes ${yearsWord} with ${at}. Congratulations, ${first}, and thank you for all the hard work!\n\nEveryone, please join us in wishing them a very happy work anniversary.\n\n{{sender_name}}`,
    };
  }
  return {
    ...base,
    subject: `Congratulations ${first} on ${yearsWord}! 🎉`,
    preheader: `${names} completes ${yearsWord} with ${at} today.`,
    body: `Hi {{first_name}},\n\nToday ${names} completes ${yearsWord} with ${at}. Thank you for all the hard work — please join us in wishing them a very happy work anniversary!\n\n{{sender_name}}`,
  };
}

const emailKey = (postId: string) => `mailer-publish-email:${postId}`;

export function PublishView() {
  const { mode, data, run } = useMailer();
  const navigate = useMailerNav();
  const today = todayIn(Date.now());
  const company = (automationSettingsOf(data).announcementSchedule ?? defaultAnnouncementSchedule()).companyName;

  const [date, setDate] = useState(today);
  const [page, setPage] = useState<SocialPageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [postId, setPostId] = useState<string | null>(null);
  const [on, setOn] = useState<Record<Network, boolean>>({
    linkedin: false,
    instagram: false,
    email: false,
  });
  const [tab, setTab] = useState<Network>("linkedin");
  const [texts, setTexts] = useState<Record<SocialProvider, string>>({
    linkedin: "",
    instagram: "",
  });
  const [email, setEmail] = useState<EmailDraft | null>(null);
  const [senders, setSenders] = useState<MailerSender[] | null>(null);
  const [senderId, setSenderId] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [redrawing, setRedrawing] = useState(false);
  const [outcomes, setOutcomes] = useState<Outcome[] | null>(null);

  const load = useCallback(async (day: string) => {
    setLoading(true);
    setError(null);
    const r = await loadSocialAction({ date: day });
    setLoading(false);
    if (!r.success) return setError(r.error);
    setPage(r.data);
    const usable = r.data.posts.filter((p) => p.status !== "dismissed");
    setPostId((current) => (usable.some((p) => p.id === current) ? current : (usable[0]?.id ?? null)));
  }, []);

  useEffect(() => {
    if (mode === "live") void load(date);
    else setLoading(false);
  }, [date, load, mode]);

  // Verified senders for the email (live mode).
  useEffect(() => {
    if (mode !== "live") return;
    void run((repo) => repo.listSenders()).then((r) => {
      if (!r.ok) return setSenders([]);
      setSenders(r.value);
      setSenderId((r.value.find((s) => s.isDefault) ?? r.value[0])?.id ?? "");
    });
  }, [mode, run]);

  const posts = (page?.posts ?? []).filter((p) => p.status !== "dismissed");
  const post = posts.find((p) => p.id === postId) ?? null;
  const account = (n: SocialProvider) => page?.accounts.find((a) => a.provider === n) ?? null;
  const postedOn = (n: Network) => n !== "email" && post?.targets?.[n]?.status === "posted";
  const available = (n: Network) => n === "email" || (Boolean(account(n)?.connected) && !postedOn(n));

  // A new occasion: fresh texts (or the saved email draft) and sensible platforms.
  useEffect(() => {
    if (!post) return;
    setTexts({
      linkedin: captionFor(post, "linkedin"),
      instagram: captionFor(post, "instagram"),
    });
    let saved: EmailDraft | null = null;
    try {
      const raw = window.localStorage.getItem(emailKey(post.id));
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<EmailDraft>;
        // Drafts saved before "Send to" had three choices used "all" for the team announcement.
        if (parsed.audience === "all") parsed.audience = "team";
        saved = { ...defaultEmail(post, company), ...parsed };
      }
    } catch {
      saved = null;
    }
    setEmail(saved ?? defaultEmail(post, company));
    const next = {
      linkedin: Boolean(account("linkedin")?.connected) && post.targets?.linkedin?.status !== "posted",
      instagram: Boolean(account("instagram")?.connected) && post.targets?.instagram?.status !== "posted",
      email: false,
    };
    setOn(next);
    setTab(next.linkedin ? "linkedin" : next.instagram ? "instagram" : "email");
    setOutcomes(null);
    setNotice(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when the occasion changes
  }, [post?.id]);

  const audience = useMemo(() => {
    if (!email || !post) return null;
    const subscribed = data.contacts.filter((c) => c.subscribed);
    const a =
      email.audience === "celebrants"
        ? { contactIds: subscribed.filter((c) => post.celebrantIds.includes(c.id)).map((c) => c.id), listIds: [] }
        : email.audience === "everyone"
          ? { contactIds: subscribed.map((c) => c.id), listIds: [] }
          : email.audience === "team"
            ? { contactIds: subscribed.filter((c) => !post.celebrantIds.includes(c.id)).map((c) => c.id), listIds: [] }
            : { contactIds: [], listIds: [email.audience] };
    return {
      input: a,
      count: resolveAudience(a, data.contacts, data.lists).recipients.length,
    };
  }, [email, post, data.contacts, data.lists]);

  if (mode !== "live") {
    return (
      <Card>
        <p className="font-medium text-navy-950">Publish works in live mode</p>
        <p className="mt-1 text-sm text-navy-700/70">It posts to your real LinkedIn and Instagram and sends real email, so it&rsquo;s off in mock mode.</p>
      </Card>
    );
  }

  const selected = NETWORKS.filter((n) => on[n]);

  /** Why a platform can't go out yet (null = ready). */
  function blockerFor(n: Network): string | null {
    if (!post) return "Pick an occasion first.";
    if (n === "email") {
      if (!email) return "Loading…";
      if (!senders?.length) return "Add a verified sender in Email Settings.";
      if (!email.subject.trim()) return "Add a subject.";
      if (!email.body.trim()) return "Write the email.";
      if (!audience?.count) {
        if (email.audience === "celebrants") return `${joinNames(post.celebrantNames)} can't get it — unsubscribed or no email address in Contacts.`;
        if (email.audience === "team") return "No one else to send to — the only subscribed contacts are the people being celebrated. Change \"Send to\" in the Email tab.";
        if (email.audience === "everyone") return "No subscribed contacts yet.";
        return "That list has no subscribed contacts. Pick another one in the Email tab.";
      }
      return null;
    }
    const acc = account(n);
    if (postedOn(n)) return "Already posted.";
    if (!acc?.configured) return `Set up ${LABEL[n]} first.`;
    if (!acc.connected) return `Connect ${LABEL[n]} first.`;
    const text = texts[n].trim();
    if (!text) return "Write the text.";
    if (text.length > NETWORK_TEXT_MAX[n]) return `Over ${NETWORK_TEXT_MAX[n].toLocaleString("en-IN")} characters.`;
    if (!imageFor(post, n)) return "The card image is missing.";
    return null;
  }

  const ready = selected.filter((n) => !blockerFor(n));
  const notReady = selected.filter((n) => blockerFor(n));

  /**
   * A new "Send to". If the text is still the starting text for the old
   * audience, swap in the starting text for the new one (a wish to Alka reads
   * differently from an announcement to the team); edited text is kept.
   */
  function changeAudience(next: string) {
    if (!post || !email) return;
    const before = defaultEmail(post, company, email.audience);
    const untouched = email.subject === before.subject && email.preheader === before.preheader && email.body === before.body;
    if (untouched && emailToOf(next) !== emailToOf(email.audience)) {
      setEmail({ ...defaultEmail(post, company, next), ctaLabel: email.ctaLabel, ctaUrl: email.ctaUrl });
    } else setEmail({ ...email, audience: next });
  }

  function toggle(n: Network, value: boolean) {
    setOn((o) => ({ ...o, [n]: value }));
    if (value) setTab(n);
  }

  const allOn = NETWORKS.some(available) && NETWORKS.filter(available).every((n) => on[n]);

  async function redrawCards() {
    if (!post) return;
    setRedrawing(true);
    setError(null);
    setNotice(null);
    const r = await redrawSocialCardAction({ id: post.id });
    setRedrawing(false);
    if (!r.success) return setError(r.error);
    setPage((p) => (p ? { ...p, posts: p.posts.map((x) => (x.id === r.data.id ? r.data : x)) } : p));
    setNotice("Cards made again with your current Brand Settings.");
  }

  async function saveDraft() {
    if (!post || !email) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      window.localStorage.setItem(emailKey(post.id), JSON.stringify(email));
    } catch {
      // Private mode etc. — the social texts are still saved below.
    }
    const social = (["linkedin", "instagram"] as const).filter((n) => !postedOn(n));
    if (social.length) {
      const r = await updateSocialCaptionsAction({
        id: post.id,
        ...Object.fromEntries(social.map((n) => [n, texts[n]])),
      });
      setSaving(false);
      if (!r.success) return setError(r.error);
    } else setSaving(false);
    setNotice("Draft saved.");
  }

  async function publish() {
    if (!post || !email || !audience) return;
    setConfirming(false);
    setPublishing(true);
    setError(null);
    setNotice(null);
    const results: Outcome[] = [];
    const social = ready.filter((n): n is SocialProvider => n !== "email");

    if (social.length) {
      const saved = await updateSocialCaptionsAction({
        id: post.id,
        ...Object.fromEntries(social.map((n) => [n, texts[n]])),
      });
      if (!saved.success) {
        results.push(...social.map((n) => ({ network: n, ok: false, text: saved.error })));
      } else {
        const r = await publishSocialPostAction({
          id: post.id,
          networks: social,
        });
        for (const n of social) {
          if (!r.success) results.push({ network: n, ok: false, text: r.error });
          else {
            const t = r.data.targets[n];
            results.push({
              network: n,
              ok: t?.status === "posted",
              text: t?.status === "posted" ? "Posted" : (t?.error ?? "Not posted."),
              url: t?.url ?? null,
            });
          }
        }
      }
    }

    if (ready.includes("email")) {
      const sender = senders?.find((s) => s.id === senderId) ?? null;
      const saved = await run((repo) =>
        repo.saveCampaign({
          name: `${post.kind === "birthday" ? "Birthday" : "Work anniversary"} — ${joinNames(post.celebrantNames)} (${post.date})`,
          kind: "announcement",
          templateId: null,
          senderName: sender?.senderName ?? "",
          eventId: null,
          audience: audience.input,
          subject: email.subject,
          preheader: email.preheader,
          body: email.body,
          ctaLabel: email.ctaLabel,
          ctaUrl: email.ctaUrl,
          showLogo: true,
          style: "designed",
        }),
      );
      if (!saved.ok) results.push({ network: "email", ok: false, text: saved.error });
      else {
        const sent = await run((repo) => repo.sendCampaign(saved.value.id, { senderId: senderId || null }));
        results.push(
          sent.ok
            ? {
                network: "email",
                ok: true,
                text: `Sending to ${audience.count} ${audience.count === 1 ? "person" : "people"} — see Campaigns for results.`,
              }
            : { network: "email", ok: false, text: sent.error },
        );
        if (sent.ok) window.localStorage.removeItem(emailKey(post.id));
      }
    }

    setOutcomes(results);
    setPublishing(false);
    await load(date);
  }

  const occasionLabel = (p: SocialPost) => `${joinNames(p.celebrantNames)} · ${p.kind === "birthday" ? "Birthday" : "Work anniversary"}`;

  return (
    <div className="space-y-6">
      {/* Occasion: day + the birthday / anniversary chip(s) */}
      <div className="flex flex-wrap items-center gap-2">
        <input type="date" aria-label="Day" className={cn(inputClasses, "w-auto")} value={date} onChange={(e) => setDate(e.target.value || today)} />
        {loading ? (
          <span className="flex items-center gap-2 text-sm text-navy-700/60">
            <Loader2 size={15} className="animate-spin" /> Loading…
          </span>
        ) : posts.length === 0 ? (
          <span className="text-sm text-navy-700/70">{page?.leftOut.length ? "No posts for this day." : "No birthdays or work anniversaries on this day."}</span>
        ) : (
          posts.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPostId(p.id)}
              className={cn(
                "rounded-full px-4 py-2 text-sm font-medium transition",
                p.id === postId ? "bg-[#fdecea] text-[#b4432f]" : "bg-navy-950/[0.04] text-navy-700/70 hover:bg-navy-950/[0.07]",
              )}
            >
              {occasionLabel(p)}
            </button>
          ))
        )}
      </div>

      <ErrorText>{error}</ErrorText>
      {page && !loading ? <LeftOutNote people={page.leftOut} /> : null}

      {post && email ? (
        <>
          {/* Publish to */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-navy-700/70">Publish to</p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <PlatformChip
                label="All"
                checked={allOn}
                color={CORAL}
                disabled={!NETWORKS.some(available)}
                onClick={() => {
                  const v = !allOn;
                  for (const n of NETWORKS) if (available(n)) toggle(n, v);
                }}
              />
              {NETWORKS.map((n) => {
                const acc = n === "email" ? null : account(n);
                return (
                  <div key={n} className="flex flex-col items-center gap-1">
                    <PlatformChip
                      label={LABEL[n]}
                      logo={<NetworkLogo n={n} size={24} />}
                      checked={on[n]}
                      color={ACCENT[n]}
                      disabled={!available(n)}
                      onClick={() => toggle(n, !on[n])}
                    />
                    {n === "email" ? null : postedOn(n) ? (
                      <span className="text-[11px] text-emerald-700">Already posted</span>
                    ) : !acc?.connected ? (
                      <button
                        type="button"
                        className="text-[11px] font-medium text-navy-950 underline underline-offset-2"
                        onClick={() => navigate({ name: n })}
                      >
                        {acc?.configured ? "Connect" : "Set up"}
                      </button>
                    ) : null}
                  </div>
                );
              })}
              <span className="text-sm text-navy-700/60">
                {selected.length} of {NETWORKS.length} selected
              </span>
            </div>
          </div>

          {/* Editor + preview */}
          <div className="@container overflow-hidden rounded-3xl border border-navy-950/[0.08] bg-white">
            <div className="flex flex-wrap items-center gap-2 border-b border-navy-950/[0.08] px-4 pt-3">
              {NETWORKS.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setTab(n)}
                  className={cn(
                    "-mb-px flex items-center gap-2 rounded-t-xl border-b-[3px] px-4 py-3 text-sm transition",
                    tab === n ? "bg-navy-950/[0.03] font-semibold text-navy-950" : "border-transparent hover:text-navy-950",
                    on[n] ? "text-navy-800" : "text-navy-700/45",
                  )}
                  style={tab === n ? { borderColor: ACCENT[n] } : undefined}
                >
                  <NetworkLogo n={n} size={22} muted={!on[n]} /> {LABEL[n]}
                  {on[n] ? null : <span className="ml-2 text-xs font-normal text-navy-700/40">off</span>}
                </button>
              ))}
              <div className="ml-auto py-2">
                <GenerateAllButton
                  networks={selected.length ? selected : NETWORKS}
                  post={post}
                  company={company}
                  hasText={Boolean(texts.linkedin.trim() || texts.instagram.trim() || email.body.trim())}
                  onText={(n, t) => setTexts((x) => ({ ...x, [n]: t }))}
                  onEmail={(e) => setEmail((x) => (x ? { ...x, ...e, ctaLabel: e.ctaLabel || x.ctaLabel } : x))}
                  onError={setError}
                  onDone={setNotice}
                  emailTo={emailToOf(email.audience)}
                />
              </div>
            </div>

            <div className="p-5 sm:p-7">
              {tab === "email" ? (
                <div className="grid gap-6 @3xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] @6xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
                  <div className="space-y-4">
                    <Field label="Subject" htmlFor="pub-subject">
                      <input
                        id="pub-subject"
                        className={inputClasses}
                        value={email.subject}
                        onChange={(e) => setEmail({ ...email, subject: e.target.value })}
                      />
                    </Field>
                    <Field label="Preview line" htmlFor="pub-pre" hint="shown next to the subject in the inbox">
                      <input
                        id="pub-pre"
                        className={inputClasses}
                        value={email.preheader}
                        onChange={(e) => setEmail({ ...email, preheader: e.target.value })}
                      />
                    </Field>
                    <Field label="Message" htmlFor="pub-body" hint="{{first_name}} and {{sender_name}} are filled in for each person">
                      <textarea
                        id="pub-body"
                        rows={8}
                        className={inputClasses}
                        value={email.body}
                        onChange={(e) => setEmail({ ...email, body: e.target.value })}
                      />
                    </Field>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Button text" htmlFor="pub-cta" hint="optional">
                        <input
                          id="pub-cta"
                          className={inputClasses}
                          value={email.ctaLabel}
                          onChange={(e) => setEmail({ ...email, ctaLabel: e.target.value })}
                          placeholder="Send your wishes"
                        />
                      </Field>
                      <Field label="Button link" htmlFor="pub-cta-url" hint="https://…">
                        <input
                          id="pub-cta-url"
                          className={inputClasses}
                          value={email.ctaUrl}
                          onChange={(e) => setEmail({ ...email, ctaUrl: e.target.value })}
                          placeholder="https://"
                        />
                      </Field>
                    </div>
                    <Field label="Send to" htmlFor="pub-aud">
                      <select id="pub-aud" className={inputClasses} value={email.audience} onChange={(e) => changeAudience(e.target.value)}>
                        <option value="celebrants">Only {joinNames(post.celebrantNames)} — a personal wish</option>
                        <option value="everyone">Everyone subscribed, {firstNames(post.celebrantNames)} included</option>
                        <option value="team">Everyone except {firstNames(post.celebrantNames)} — a team announcement</option>
                        {data.lists.map((l) => (
                          <option key={l.id} value={l.id}>
                            List · {l.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <p className="text-xs text-navy-700/60">
                      {audience?.count ?? 0} {audience?.count === 1 ? "person" : "people"} · sent as a Mailer campaign with your Brand Settings and an
                      unsubscribe link.
                      {email.audience !== "team"
                        ? " If a birthday / work anniversary email is switched on in Automations, they may get that one too."
                        : ""}
                    </p>
                    <AiBar
                      platform="email"
                      post={post}
                      company={company}
                      emailTo={emailToOf(email.audience)}
                      current={[email.subject, email.body].join("\n\n")}
                      onEmail={(e) => setEmail((x) => (x ? { ...x, ...e } : x))}
                      onError={setError}
                    />
                  </div>
                  <div>
                    <PreviewHeading where="in the inbox" />
                    <div className="min-h-[520px]">
                      <EmailPreview
                        kind="announcement"
                        content={{
                          subject: email.subject,
                          preheader: email.preheader,
                          body: email.body,
                          ctaLabel: email.ctaLabel,
                          ctaUrl: email.ctaUrl,
                          style: "designed",
                        }}
                        senderName={senders?.find((s) => s.id === senderId)?.senderName ?? ""}
                        event={null}
                        contacts={data.contacts.filter((c) => c.subscribed).slice(0, 25)}
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid gap-6 @3xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] @6xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
                  <div className="space-y-5">
                    <div>
                      <div className="mb-1.5 flex items-baseline justify-between gap-2">
                        <label htmlFor="pub-text" className="text-sm font-semibold text-navy-950">
                          {tab === "linkedin" ? "Post text" : "Caption"}
                        </label>
                        <span className={cn("text-xs", texts[tab].length > NETWORK_TEXT_MAX[tab] ? "text-red-600" : "text-navy-700/55")}>
                          {texts[tab].length.toLocaleString("en-IN")} / {NETWORK_TEXT_MAX[tab].toLocaleString("en-IN")}
                        </span>
                      </div>
                      <textarea
                        id="pub-text"
                        rows={9}
                        className={inputClasses}
                        value={texts[tab]}
                        onChange={(e) => setTexts((x) => ({ ...x, [tab]: e.target.value }))}
                      />
                    </div>

                    <Hashtags text={texts[tab]} onText={(t) => setTexts((x) => ({ ...x, [tab]: t }))} />

                    <div>
                      <p className="mb-1.5 text-sm font-semibold text-navy-950">
                        Image <span className="ml-1 font-normal text-navy-700/55">{tab === "linkedin" ? "1200 × 627 · wide" : "1080 × 1350 · tall 4:5"}</span>
                      </p>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-navy-950/10 p-3">
                        {imageFor(post, tab) ? (
                          // eslint-disable-next-line @next/next/no-img-element -- Storage URL, no optimisation needed for a thumbnail
                          <img
                            src={imageFor(post, tab)!}
                            alt=""
                            className={cn("h-16 shrink-0 rounded-xl bg-navy-950/[0.04] object-cover", tab === "linkedin" ? "w-[122px]" : "w-[52px]")}
                          />
                        ) : (
                          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-navy-950/[0.05] text-navy-700/45">
                            <ImageIcon size={20} />
                          </span>
                        )}
                        <div className="min-w-[160px] flex-1">
                          <p className="truncate font-medium text-navy-950">{`${post.kind === "birthday" ? "birthday" : "anniversary"}-${tab}-card.jpg`}</p>
                          <p className="text-sm text-navy-700/60">
                            {!imageFor(post, tab)
                              ? "Not made yet"
                              : post.images?.[tab]
                                ? `${LABEL[tab]} design · colours and logo from Brand Settings`
                                : "The square card (made before the separate designs)"}
                          </p>
                        </div>
                        <div className="flex shrink-0 gap-2">
                          <button type="button" className={secondaryButton} disabled={redrawing || postedOn(tab)} onClick={() => void redrawCards()}>
                            {redrawing ? <Loader2 size={15} className="animate-spin" /> : null} Make again
                          </button>
                          <button type="button" className={secondaryButton} onClick={() => navigate({ name: "brand" })}>
                            Change
                          </button>
                        </div>
                      </div>
                    </div>

                    <AiBar
                      platform={tab}
                      post={post}
                      company={company}
                      current={texts[tab]}
                      onText={(t) => setTexts((x) => ({ ...x, [tab]: t }))}
                      onError={setError}
                    />
                  </div>

                  <div>
                    <PreviewHeading where={`on ${LABEL[tab]}`} />
                    <div className="rounded-2xl bg-[#f3f2ef] p-4 sm:p-5">
                      <div className="mx-auto max-w-lg">
                        {tab === "linkedin" ? (
                          <LinkedInPreview
                            text={texts.linkedin}
                            image={imageFor(post, "linkedin")}
                            author={account("linkedin")?.name ?? company ?? "Your profile"}
                          />
                        ) : (
                          <InstagramPreview text={texts.instagram} image={imageFor(post, "instagram")} handle={account("instagram")?.name ?? "your_account"} />
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {outcomes ? (
            <Card className="space-y-2">
              <p className="font-medium text-navy-950">Result</p>
              {outcomes.map((o) => (
                <p key={o.network} className={cn("flex flex-wrap items-center gap-2 text-sm", o.ok ? "text-emerald-800" : "text-red-700")}>
                  <NetworkLogo n={o.network} size={20} /> <b>{LABEL[o.network]}:</b> {o.text}
                  {o.url ? (
                    <a href={o.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline">
                      View <ExternalLink size={12} />
                    </a>
                  ) : null}
                </p>
              ))}
            </Card>
          ) : null}

          {/* Ready to publish */}
          <div className="flex flex-wrap items-center gap-4 rounded-3xl border border-navy-950/[0.08] bg-white px-6 py-5">
            <div className="min-w-0 flex-1">
              <p className="text-lg font-semibold text-navy-950">
                {ready.length === 0 ? "Nothing ready yet" : notReady.length ? `${ready.length} of ${selected.length} ready to publish` : "Ready to publish"}
              </p>
              <div className="mt-1 flex flex-wrap gap-x-6 gap-y-1">
                {ready.map((n) => (
                  <span key={n} className="flex items-center gap-1.5 text-sm text-navy-700/70">
                    <NetworkLogo n={n} size={18} /> {LABEL[n]}
                  </span>
                ))}
                {notReady.map((n) => (
                  <span key={n} className="flex items-center gap-1.5 text-sm text-navy-700/40 line-through decoration-amber-500/60">
                    <NetworkLogo n={n} size={18} muted /> {LABEL[n]}
                  </span>
                ))}
                {selected.length === 0 ? <span className="text-sm text-navy-700/60">Pick at least one platform above.</span> : null}
              </div>
              {notReady.map((n) => (
                <p key={n} className="mt-1 text-xs font-medium text-amber-700">
                  {LABEL[n]} will be skipped: {blockerFor(n)}
                </p>
              ))}
              {notice ? (
                <p className="mt-1 flex items-center gap-1 text-xs font-medium text-emerald-700">
                  <Check size={13} /> {notice}
                </p>
              ) : null}
            </div>
            <button type="button" className={cn(secondaryButton, "rounded-full px-6")} disabled={saving || publishing} onClick={() => void saveDraft()}>
              {saving ? <Loader2 size={15} className="animate-spin" /> : null} Save draft
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-full px-7 py-3 text-sm font-semibold text-white shadow-sm transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
              style={{ background: CORAL }}
              disabled={ready.length === 0 || publishing}
              onClick={() => setConfirming(true)}
            >
              {publishing ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} Publish ({notReady.length ? `${ready.length} of ${selected.length}` : ready.length})
            </button>
          </div>
        </>
      ) : null}

      {confirming && post && audience ? (
        <Modal title="Publish now?" onClose={() => setConfirming(false)}>
          <ul className="space-y-2 text-sm text-navy-800">
            {ready.map((n) => (
              <li key={n} className="flex items-start gap-2">
                <NetworkLogo n={n} size={20} />
                <span>
                  {n === "email"
                    ? `Email to ${audience.count} ${audience.count === 1 ? "person" : "people"}.`
                    : `Public ${LABEL[n]} post as ${account(n)?.name ?? "your account"}.`}
                </span>
              </li>
            ))}
          </ul>
          {ready.includes("email") && (senders?.length ?? 0) > 1 ? (
            <div className="mt-4">
              <Field label="Send the email from" htmlFor="pub-sender">
                <select id="pub-sender" className={inputClasses} value={senderId} onChange={(e) => setSenderId(e.target.value)}>
                  {senders!.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label} · {s.fromEmail}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          ) : null}
          <p className="mt-4 text-xs text-navy-700/60">Posts can&rsquo;t be unpublished from here — delete them on LinkedIn/Instagram if needed.</p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className={secondaryButton} onClick={() => setConfirming(false)}>
              Cancel
            </button>
            <button type="button" className={primaryButton} onClick={() => void publish()}>
              <Send size={15} /> Yes, publish
            </button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------

function PlatformChip({
  label,
  logo,
  checked,
  color,
  disabled,
  onClick,
}: {
  label: string;
  logo?: React.ReactNode;
  checked: boolean;
  color: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex items-center gap-2.5 rounded-full border-2 py-2.5 pl-3 pr-5 text-[15px] font-medium transition disabled:cursor-not-allowed disabled:opacity-45",
        checked ? "bg-white text-navy-950" : "border-navy-950/[0.08] bg-navy-950/[0.03] text-navy-800 hover:bg-navy-950/[0.06]",
      )}
      style={checked ? { borderColor: color } : undefined}
    >
      <span
        className={cn("flex h-6 w-6 items-center justify-center rounded-full border-2", checked ? "text-white" : "border-navy-950/20 bg-white")}
        style={checked ? { background: color, borderColor: color } : undefined}
      >
        {checked ? <Check size={14} strokeWidth={3} /> : null}
      </span>
      {logo}
      {label}
    </button>
  );
}

function PreviewHeading({ where }: { where: string }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-navy-700/60">Preview</p>
      <p className="text-xs text-navy-700/55">As it appears {where}</p>
    </div>
  );
}

function AiBar({
  platform,
  post,
  company,
  current,
  onText,
  onEmail,
  onError,
  emailTo,
}: {
  platform: Network;
  post: SocialPost;
  company: string;
  current: string;
  /** Email only: who it goes to, so the AI writes a wish or an announcement. */
  emailTo?: EmailTo;
  onText?: (t: string) => void;
  onEmail?: (e: Pick<EmailDraft, "subject" | "preheader" | "body" | "ctaLabel">) => void;
  onError: (e: string | null) => void;
}) {
  const { data } = useMailer();
  const [tone, setTone] = useState<CopyTone>(platform === "instagram" ? "warm" : "professional");
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const hasText = Boolean(current.trim());

  async function write() {
    setBusy(true);
    onError(null);
    const r = await generateCelebrationCopyAction({
      platform,
      kind: post.kind,
      names: post.celebrantNames,
      people: namesOf(data.contacts),
      years: post.years,
      companyName: company,
      tone,
      instruction,
      current: hasText ? current : "",
      emailTo,
    });
    setBusy(false);
    if (!r.success) return onError(r.error);
    if (r.data.platform === "email")
      onEmail?.({
        subject: r.data.subject,
        preheader: r.data.preheader,
        body: r.data.body,
        ctaLabel: r.data.ctaLabel,
      });
    else onText?.(r.data.text);
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#ffd9cf] bg-[#fff8f5] px-4 py-3">
      <button
        type="button"
        disabled={busy}
        onClick={() => void write()}
        className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#b4432f] hover:underline disabled:opacity-60"
      >
        {busy ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} {hasText ? "Rewrite with AI" : "Write with AI"}
      </button>
      <input
        aria-label="Anything to add for the AI?"
        className="min-w-[140px] flex-1 border-0 bg-transparent px-2 text-sm text-navy-800 placeholder:text-navy-700/40 focus:outline-none"
        value={instruction}
        onChange={(e) => setInstruction(e.target.value)}
        placeholder="Optional note, e.g. she leads our design team"
        maxLength={500}
      />
      <select
        aria-label="Tone"
        className="border-0 bg-transparent text-sm text-[#b4432f] focus:outline-none"
        value={tone}
        onChange={(e) => setTone(e.target.value as CopyTone)}
      >
        {COPY_TONES.map((t) => (
          <option key={t.tone} value={t.tone}>
            {t.label} tone
          </option>
        ))}
      </select>
    </div>
  );
}

/** One click: a fresh AI version for every selected platform (all three if none is selected). */
function GenerateAllButton({
  networks,
  post,
  company,
  hasText,
  onText,
  onEmail,
  onError,
  onDone,
  emailTo,
}: {
  networks: Network[];
  emailTo: EmailTo;
  post: SocialPost;
  company: string;
  hasText: boolean;
  onText: (n: SocialProvider, t: string) => void;
  onEmail: (e: Pick<EmailDraft, "subject" | "preheader" | "body" | "ctaLabel">) => void;
  onError: (e: string | null) => void;
  onDone: (msg: string | null) => void;
}) {
  const { data } = useMailer();
  const [tone, setTone] = useState<CopyTone>("professional");
  const [busy, setBusy] = useState(false);

  async function generate() {
    const names = networks.map((n) => LABEL[n]).join(", ");
    if (hasText && !window.confirm(`Generate new ${names} versions with AI? This replaces the current text.`)) return;
    setBusy(true);
    onError(null);
    onDone(null);
    const results = await Promise.all(
      networks.map((n) =>
        generateCelebrationCopyAction({
          platform: n,
          kind: post.kind,
          names: post.celebrantNames,
          people: namesOf(data.contacts),
          years: post.years,
          companyName: company,
          // Instagram reads better warm unless the admin picked "fun".
          tone: n === "instagram" && tone === "professional" ? "warm" : tone,
          emailTo,
        }),
      ),
    );
    setBusy(false);
    const failed: string[] = [];
    for (const r of results) {
      if (!r.success) {
        failed.push(r.error);
        continue;
      }
      if (r.data.platform === "email")
        onEmail({
          subject: r.data.subject,
          preheader: r.data.preheader,
          body: r.data.body,
          ctaLabel: r.data.ctaLabel,
        });
      else onText(r.data.platform, r.data.text);
    }
    if (failed.length) onError(failed[0] ?? "AI couldn't write this.");
    if (failed.length < networks.length)
      onDone(`AI wrote ${networks.length - failed.length} of ${networks.length} versions — check each tab before publishing.`);
  }

  return (
    <div className="flex items-center gap-1 rounded-full p-1 pl-1" style={{ background: "#fff1ec" }}>
      <button
        type="button"
        disabled={busy}
        onClick={() => void generate()}
        className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold text-white transition hover:brightness-105 disabled:opacity-60"
        style={{ background: CORAL }}
      >
        {busy ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} Generate all with AI
        <span className="font-normal opacity-85">({networks.length})</span>
      </button>
      <select
        aria-label="Tone for all"
        className="border-0 bg-transparent pr-2 text-sm text-[#b4432f] focus:outline-none"
        value={tone}
        onChange={(e) => setTone(e.target.value as CopyTone)}
      >
        {COPY_TONES.map((t) => (
          <option key={t.tone} value={t.tone}>
            {t.label}
          </option>
        ))}
      </select>
    </div>
  );
}

