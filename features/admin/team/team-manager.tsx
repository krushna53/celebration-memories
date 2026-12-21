"use client";

import { useState, useTransition } from "react";
import { Loader2, Mail, KeyRound, UserMinus, UserPlus, X } from "lucide-react";

import { cn } from "@/lib/utils";
import type { TeamMember, TeamRole } from "@/services/admin-team";
import {
  addTeamMemberWithPasswordAction,
  inviteTeamMemberAction,
  removeTeamMemberAction,
} from "@/features/admin/team/actions";


const inputClasses =
  "w-full rounded-lg border border-navy-950/15 bg-white px-3 py-2.5 text-sm text-navy-950 placeholder:text-navy-700/40 focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500/30";
const labelClasses = "text-xs font-medium uppercase tracking-[0.15em] text-navy-700/70";

const ACCESS_OPTIONS: { value: TeamRole; label: string; description: string }[] = [
  { value: "client", label: "Full access", description: "Everything on this event — settings, guests, design, memories." },
  {
    value: "reviewer",
    label: "Reviewer",
    description: "Only views RSVPs and reports, and approves or rejects guest memories.",
  },
];

interface TeamManagerProps {
  memberCap: number;
  eventId: string;
  currentAdminId: string;
  initialMembers: TeamMember[];
  initiallyAdding?: boolean;
  /** The platform owner can also make an existing account's main event this one. */
  isOwner?: boolean;
}

/**
 * Lets a client (or the owner, viewing this event) manage everyone
 * with dashboard access to ONE event — up to TEAM_MEMBER_CAP total.
 * Two ways to add someone (features/admin/team/actions.ts's two
 * actions): an emailed invite the family member completes themselves,
 * or a password the inviting client sets directly and shares out of
 * band. Both land the new person as a full-access "client" admin —
 * there's no lighter/view-only role today.
 */
export function TeamManager({ memberCap, eventId, currentAdminId, initialMembers, initiallyAdding = false, isOwner = false }: TeamManagerProps) {
  const [members, setMembers] = useState(initialMembers);
  const [showAddForm, setShowAddForm] = useState(initiallyAdding);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const atCap = members.length >= memberCap;

  function handleRemove(member: TeamMember) {
    if (!confirm(`Remove dashboard access for ${member.name || member.email}? They'll lose access to this event.`)) {
      return;
    }
    setListError(null);
    setBusyId(member.id);
    startTransition(async () => {
      const result = await removeTeamMemberAction(eventId, member.id);
      setBusyId(null);
      if (result.success) {
        setMembers((prev) => prev.filter((m) => m.id !== member.id));
      } else {
        setListError(result.error);
      }
    });
  }

  return (
    <div>
      <div className="overflow-hidden rounded-xl border border-navy-950/10 bg-white">
        <table className="stack-table w-full text-left text-sm">
          <thead className="bg-navy-950/5 text-xs uppercase tracking-wide text-navy-700/60">
            <tr>
              <th className="px-4 py-3">Member</th>
              <th className="px-4 py-3">Joined</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-navy-950/5">
            {members.map((member) => (
              <tr key={member.id}>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2 font-medium text-navy-950">
                    {member.name || "—"}
                    {member.id === currentAdminId ? (
                      <span className="rounded-full bg-gold-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-gold-700">
                        You
                      </span>
                    ) : null}
                    {member.role === "reviewer" ? (
                      <span className="rounded-full bg-navy-950/5 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-navy-700/70">
                        Reviewer
                      </span>
                    ) : null}
                  </div>
                  <div className="text-xs text-navy-700/50">{member.email}</div>
                </td>
                <td data-label="Joined" className="px-4 py-3 text-navy-700/70">
                  {new Date(member.createdAt).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                </td>
                <td className="px-4 py-3 text-right">
                  {member.id !== currentAdminId ? (
                    <button
                      type="button"
                      disabled={busyId === member.id}
                      onClick={() => handleRemove(member)}
                      className="inline-flex items-center gap-1 text-xs text-navy-700/60 hover:text-red-600 disabled:opacity-50"
                    >
                      {busyId === member.id ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <UserMinus size={13} />
                      )}
                      Remove
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {listError ? (
        <p className="mt-3 text-sm text-red-600" role="alert">
          {listError}
        </p>
      ) : null}

      <p className="mt-3 text-xs text-navy-700/50">
        {members.length} of {memberCap} team members
      </p>

      {notice ? (
        <p className="mt-3 rounded-lg bg-gold-500/10 px-3 py-2 text-sm text-navy-700/80" role="status">
          {notice}
        </p>
      ) : null}

      {showAddForm ? (
        <AddMemberForm
          eventId={eventId}
          isOwner={isOwner}
          defaultMakeEventOwner={initiallyAdding}
          onClose={() => setShowAddForm(false)}
          onAdded={(member, existingAccount, emailed) => {
            setMembers((prev) => [...prev, member]);
            setShowAddForm(false);
            setNotice(
              existingAccount
                ? `${member.name || member.email} already had an EveryMoment login, so they've been given access to this event too. They sign in with their usual password and pick it under “Switch event” — we've emailed to let them know.`
                : emailed
                  ? `We've emailed ${member.name || member.email} where to sign in. The password isn't in the email — share it with them yourself.`
                  : null,
            );
          }}
        />
      ) : (
        <button
          type="button"
          disabled={atCap}
          onClick={() => setShowAddForm(true)}
          className="tap-target mt-4 flex items-center gap-2 rounded-full border border-gold-500/40 px-4 py-2 text-sm font-medium text-gold-700 transition-luxury duration-200 hover:border-gold-500 hover:bg-gold-500/5 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <UserPlus size={16} />
          {atCap ? "Team is full" : "Add a Team Member"}
        </button>
      )}
    </div>
  );
}

function AddMemberForm({
  eventId,
  isOwner,
  defaultMakeEventOwner,
  onClose,
  onAdded,
}: {
  eventId: string;
  isOwner: boolean;
  /** Pre-ticked when the owner arrived via "Create Login" on /admin/events — that's someone being set up as this event's owner. */
  defaultMakeEventOwner: boolean;
  onClose: () => void;
  onAdded: (member: TeamMember, existingAccount: boolean, emailed: boolean) => void;
}) {
  const [method, setMethod] = useState<"invite" | "password">("invite");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [makeEventOwner, setMakeEventOwner] = useState(defaultMakeEventOwner);
  const [access, setAccess] = useState<TeamRole>("client");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const result =
      method === "invite"
        ? await inviteTeamMemberAction(eventId, name, email, isOwner && makeEventOwner && access === "client", access)
        : await addTeamMemberWithPasswordAction(
            eventId,
            name,
            email,
            password,
            isOwner && makeEventOwner && access === "client",
            access,
          );

    setSubmitting(false);

    if (!result.success) {
      setError(result.error);
      return;
    }

    if (result.member) onAdded(result.member, result.existingAccount === true, result.emailed === true);
  }

  return (
    <div className="mt-4 rounded-xl border border-gold-500/20 bg-gold-500/5 p-5">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-base text-navy-950">Add a Team Member</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cancel"
          className="tap-target text-navy-700/50 hover:text-navy-950"
        >
          <X size={16} />
        </button>
      </div>

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={() => setMethod("invite")}
          className={cn(
            "flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-luxury duration-200",
            method === "invite"
              ? "border-gold-500 bg-gold-500/10 text-navy-950"
              : "border-navy-950/15 text-navy-700/60",
          )}
        >
          <Mail size={13} /> Send Invite Email
        </button>
        <button
          type="button"
          onClick={() => setMethod("password")}
          className={cn(
            "flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-luxury duration-200",
            method === "password"
              ? "border-gold-500 bg-gold-500/10 text-navy-950"
              : "border-navy-950/15 text-navy-700/60",
          )}
        >
          <KeyRound size={13} /> Set Password Myself
        </button>
      </div>

      <p className="mt-3 text-xs text-navy-700/60">
        {method === "invite"
          ? "New people get an invite email. Anyone who already uses EveryMoment (even for another event) is simply given access to this event too — they keep their login and find it under “Switch event”."
          : "Choose a password for a new account. Anyone who already uses EveryMoment keeps their current password (the one you type isn’t used) and just gets access to this event too."}
      </p>

      <form onSubmit={onSubmit} className="mt-4 grid gap-3">
        <fieldset>
          <legend className={labelClasses}>Access</legend>
          <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
            {ACCESS_OPTIONS.map((option) => (
              <label
                key={option.value}
                className={cn(
                  "flex cursor-pointer items-start gap-2.5 rounded-lg border bg-white p-3 text-sm text-navy-950",
                  access === option.value ? "border-gold-500" : "border-navy-950/10",
                )}
              >
                <input
                  type="radio"
                  name="member-access"
                  value={option.value}
                  checked={access === option.value}
                  onChange={() => setAccess(option.value)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-gold-500"
                />
                <span>
                  {option.label}
                  <span className="mt-0.5 block text-xs text-navy-700/60">{option.description}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <label className={labelClasses} htmlFor="member-name">
            Name
          </label>
          <input
            id="member-name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={`${inputClasses} mt-1.5`}
          />
        </div>
        <div>
          <label className={labelClasses} htmlFor="member-email">
            Email
          </label>
          <input
            id="member-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={`${inputClasses} mt-1.5`}
          />
        </div>
        {method === "password" ? (
          <div>
            <label className={labelClasses} htmlFor="member-password">
              Password
            </label>
            <input
              id="member-password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={`${inputClasses} mt-1.5`}
            />
          </div>
        ) : null}

        {isOwner && access === "client" ? (
          <label className="flex items-start gap-2.5 rounded-lg border border-navy-950/10 bg-white p-3 text-sm text-navy-950">
            <input
              type="checkbox"
              checked={makeEventOwner}
              onChange={(e) => setMakeEventOwner(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-gold-500"
            />
            <span>
              Assign as owner of this event
              <span className="mt-0.5 block text-xs text-navy-700/60">
                If this email already has a login, this becomes their main event — they&rsquo;re shown as its owner on
                All Events and land on it when they sign in. Their other events stay under &ldquo;Switch event&rdquo;.
                New logins are always this event&rsquo;s owner.
              </span>
            </span>
          </label>
        ) : null}

        {error ? (
          <p className="text-sm text-red-600" role="alert">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={submitting}
          className="mt-1 flex items-center justify-center gap-2 rounded-full bg-gold-500 px-5 py-2.5 text-sm font-medium text-navy-950 transition-luxury duration-200 hover:brightness-110 disabled:opacity-60"
        >
          {submitting ? (
            <Loader2 className="animate-spin" size={16} />
          ) : method === "invite" ? (
            "Send Invite"
          ) : (
            "Add Member"
          )}
        </button>
      </form>
    </div>
  );
}
