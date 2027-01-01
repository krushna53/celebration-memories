"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Loader2, LogIn } from "lucide-react";

import { ASK_TERMS_PARAM } from "@/lib/legal";
import { supabaseBrowser } from "@/lib/supabase/client";
import { GoogleAuthButton } from "@/features/admin/auth/google-auth-button";
import { EmailAuthDisclosure } from "@/features/auth/email-auth-disclosure";
import { resolveLoginDestinationAction } from "@/features/auth/actions";
import { StartBuildingButton } from "@/features/start/start-building-button";

const inputClasses =
  "w-full rounded-lg border border-navy-950/15 bg-white px-4 py-2.5 text-sm text-navy-950 placeholder:text-navy-700/40 focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500/30";

/**
 * One shared sign-in form for all three of this app's account types —
 * admin (event hosts + Krushna Web Works), business (marketplace
 * vendors), and forms (Custom Form Builder owners). Replaces what used
 * to be three near-identical copies (app/admin/login,
 * app/business/login, app/forms/login) — those routes now just
 * redirect here (see each page.tsx), so old links/bookmarks keep
 * working.
 *
 * After a successful sign-in (password, Google or an emailed link), routing is decided
 * server-side by features/auth/actions.ts's resolveLoginDestinationAction —
 * admin first, then business, then forms, then a couple's wedding (see that file's doc comment
 * for why no "which dashboard?" picker is shown). The same resolution
 * also runs once on mount, so landing here already signed in (e.g. the
 * Google OAuth round-trip through /auth/callback?next=/login, or simply
 * revisiting /login while a session is still active) redirects
 * immediately instead of showing the form pointlessly.
 *
 * `next` is set when a couple comes from Pay or Save draft (/login?next=…): they go back to that wedding,
 * and the emailed link may create their account.
 */
export function UnifiedLoginForm({ next }: { next?: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const justVerified = searchParams.get("verified") === "1";
  const signInFailed = searchParams.get("auth_error") === "1";
  // where the Google and emailed links come back to
  const callbackUrl = () => `${typeof window !== "undefined" ? window.location.origin : ""}/auth/callback?next=${encodeURIComponent(next ?? "/login")}`;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  // Couples sign up with an emailed link, so after Pay or Save draft that comes first; everyone else starts with the password.
  const [byLink, setByLink] = useState(Boolean(next));
  const [linkSent, setLinkSent] = useState(false);

  useEffect(() => {
    if (next) return; // the page itself already sent a signed-in couple on
    let cancelled = false;
    (async () => {
      const {
        data: { session },
      } = await supabaseBrowser().auth.getSession();
      if (cancelled || !session) return;
      setRedirecting(true);
      await goToDestination();
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function goToDestination() {
    if (next) {
      router.replace(next);
      router.refresh();
      return;
    }
    const destination = await resolveLoginDestinationAction();
    if (destination.kind === "none") {
      setRedirecting(false);
      setError("This account isn't set up on EveryMoment yet — see the links below to get started.");
      return;
    }
    router.replace(destination.path);
    router.refresh();
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    if (byLink) {
      try {
        const { error: linkError } = await supabaseBrowser().auth.signInWithOtp({
          email,
          options: { emailRedirectTo: callbackUrl(), shouldCreateUser: Boolean(next) },
        });
        // An email without an account gets the same message as one with, so this page never tells who has an account.
        if (linkError && linkError.code !== "otp_disabled") setError(linkError.message);
        else setLinkSent(true);
      } catch {
        setError("Could not send the link. Please try again.");
      } finally {
        setLoading(false);
      }
      return;
    }

    const { error: signInError } = await supabaseBrowser().auth.signInWithPassword({ email, password });

    if (signInError) {
      setLoading(false);
      setError(
        signInError.message.toLowerCase().includes("email not confirmed")
          ? "Please verify your email first — check your inbox for the link we sent."
          : "Invalid email or password.",
      );
      return;
    }

    await goToDestination();
    setLoading(false);
  }

  if (redirecting) {
    return (
      <div className="flex w-full max-w-sm flex-col items-center gap-3 rounded-2xl border border-gold-500/20 bg-navy-900 p-8 text-center shadow-xl">
        <Loader2 className="animate-spin text-gold-300" size={22} />
        <p className="text-sm text-ivory-100/70">Signing you in...</p>
      </div>
    );
  }

  return (
    <div className="w-full max-w-sm rounded-2xl border border-gold-500/20 bg-navy-900 p-8 text-center shadow-xl">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-gold-500/15 text-gold-300">
        <LogIn size={22} />
      </div>
      <h1 className="mt-4 font-display text-2xl text-ivory-50">Sign In</h1>
      <p className="mt-1 text-sm text-ivory-100/60">
        {!next
          ? "One login for your EveryMoment dashboard."
          : next.includes("then=edit")
            ? "Your draft is saved. Sign in or create your account to keep it and carry on editing."
            : "Your edits are saved. Sign in to pay, choose your web address and publish."}
      </p>

      {justVerified ? (
        <p className="mt-4 flex items-center justify-center gap-1.5 rounded-lg bg-green-500/10 px-3 py-2 text-xs text-green-300">
          <CheckCircle2 size={14} /> Email verified — you can sign in now.
        </p>
      ) : null}

      {signInFailed ? (
        <p className="mt-4 rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-300" role="alert">
          That sign-in didn&rsquo;t finish. Please try again.
        </p>
      ) : null}

      <div className="mt-6">
        <GoogleAuthButton
          label={next ? "Continue with Google" : "Sign in with Google"}
          // Couples coming from Pay or Save draft aren't stopped for the terms question.
          redirectTo={`${callbackUrl()}${next ? "" : ASK_TERMS_PARAM}`}
        />
      </div>
      <EmailAuthDisclosure variant="dark" defaultOpen={justVerified || Boolean(next)}>
        <form onSubmit={onSubmit} className="grid gap-4 text-left">
          <div>
            <label htmlFor="email" className="text-xs uppercase tracking-[0.15em] text-ivory-100/60">
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              value={email}
              autoComplete="email"
              onChange={(e) => {
                setEmail(e.target.value);
                setLinkSent(false);
              }}
              className={`${inputClasses} mt-1.5`}
            />
          </div>
          {byLink ? null : <div>
            <label htmlFor="password" className="text-xs uppercase tracking-[0.15em] text-ivory-100/60">
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              value={password}
              autoComplete="current-password"
              onChange={(e) => setPassword(e.target.value)}
              className={`${inputClasses} mt-1.5`}
            />
          </div>}

          {error ? (
            <p className="text-sm text-red-400" role="alert">
              {error}
            </p>
          ) : null}

          {linkSent ? (
            <p className="text-sm text-green-300" role="status">
              {next
                ? "Check your email for a sign-in link. It opens your invitation with everything you filled in."
                : "If this email has an account, a sign-in link is on its way. Check your inbox."}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={loading}
            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-full bg-gold-500 px-4 py-2.5 text-sm font-medium text-navy-950 hover:brightness-110 disabled:opacity-60"
          >
            {loading ? <Loader2 className="animate-spin" size={16} /> : !byLink ? "Sign In" : linkSent ? "Send the link again" : "Email me a sign-in link"}
          </button>
          <button
            type="button"
            onClick={() => {
              setByLink((v) => !v);
              setError(null);
              setLinkSent(false);
            }}
            className="min-h-11 text-sm text-gold-300 underline underline-offset-4 hover:text-gold-200"
          >
            {byLink ? "Use my password instead" : "No password? Email me a sign-in link"}
          </button>
        </form>
      </EmailAuthDisclosure>

      {next ? <p className="mt-6 text-sm text-ivory-100/60">New here? Google or the email link also creates your account.</p> : <>
      <p className="mt-6 text-sm text-ivory-100/60">
        Don&rsquo;t have an account?{" "}
        <Link href="/signup" className="font-medium text-gold-300 underline underline-offset-4 hover:text-gold-200">
          Create an account
        </Link>
      </p>
      <p className="mt-3 text-sm text-ivory-100/60">
        Photographer, caterer or other event vendor?{" "}
        <Link href="/business/signup" className="font-medium text-gold-300 underline underline-offset-4 hover:text-gold-200">
          Create a vendor account
        </Link>
      </p>
      <div className="mt-3 text-sm text-ivory-100/60">
        Or start without one:{" "}
        <StartBuildingButton plain formClassName="inline" className="text-gold-300 underline underline-offset-4 hover:text-gold-200">
          Build your event site
        </StartBuildingButton>
        {" or "}
        <Link href="/forms/new" className="text-gold-300 underline underline-offset-4 hover:text-gold-200">
          build a form
        </Link>
        .
      </div>
      </>}
    </div>
  );
}
