"use client";

import { useActionState } from "react";
import { clientOtpAction } from "./auth-actions";

export function ClientOtpForm() {
  const [state, action, pending] = useActionState(clientOtpAction, {});
  return (
    <form action={action} className="grid gap-4">
      <label className="grid gap-1 text-sm font-medium">
        Email address
        <input className="rounded-lg border border-slate-300 p-3" type="email" name="email" autoComplete="email"
          defaultValue={state.email} readOnly={!!state.email} required maxLength={254} />
      </label>
      {state.email && (
        <label className="grid gap-1 text-sm font-medium">
          Sign-in code
          <input className="rounded-lg border border-slate-300 p-3" name="code" inputMode="numeric"
            autoComplete="one-time-code" maxLength={10} required />
        </label>
      )}
      {state.message && <p role="status" className="text-sm">{state.message}</p>}
      <button name="intent" value={state.email ? "verify" : "send"} disabled={pending}
        className="rounded-lg bg-navy-950 p-3 font-semibold text-white disabled:opacity-60">
        {pending ? "Please wait…" : state.email ? "Verify and continue" : "Email me a code"}
      </button>
      {state.email && (
        <button name="intent" value="send" formNoValidate disabled={pending} className="text-sm underline">
          Send another code
        </button>
      )}
    </form>
  );
}
