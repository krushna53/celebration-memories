"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Database, Loader2 } from "lucide-react";

import { loadHrAction, type HrSnapshot } from "@/features/hr/actions";
import type { Employee } from "@/lib/hr/employees";
import type { HrSettings } from "@/lib/hr/settings";
import { Card, ErrorText, secondaryButton } from "@/features/mailer/components/ui";

/**
 * Loads the company's HR data once for the HR screens inside the Mailer
 * (features/mailer/mailer-app.tsx). Every change goes through a Server
 * Action, then updates this copy, so the screens stay in step.
 */
interface HrContextValue {
  snapshot: HrSnapshot;
  reload: () => Promise<void>;
  /** Puts a saved employee into the list (added or replaced). */
  putEmployee: (e: Employee) => void;
  setEmployees: (list: Employee[]) => void;
  setSettings: (s: HrSettings) => void;
}

const HrContext = createContext<HrContextValue | null>(null);

export function useHr(): HrContextValue {
  const value = useContext(HrContext);
  if (!value) throw new Error("useHr must be used inside HrProvider.");
  return value;
}

export function HrProvider({ children }: { children: React.ReactNode }) {
  const [snapshot, setSnapshot] = useState<HrSnapshot | null>(null);
  const [error, setError] = useState<{ message: string; setup: boolean } | null>(null);

  const reload = useCallback(async () => {
    const r = await loadHrAction();
    if (r.success) {
      setSnapshot(r.data);
      setError(null);
    } else setError({ message: r.error, setup: Boolean(r.setupPending) });
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (error && !snapshot) {
    return (
      <Card className="max-w-2xl">
        {error.setup ? (
          <div className="flex gap-3">
            <Database size={20} className="mt-0.5 shrink-0 text-navy-700/60" aria-hidden="true" />
            <div>
              <p className="font-medium text-navy-950">HR Management isn&rsquo;t connected to Firebase yet</p>
              <p className="mt-1 text-sm text-navy-700/70">{error.message}</p>
            </div>
          </div>
        ) : (
          <ErrorText>{error.message}</ErrorText>
        )}
        <button type="button" onClick={() => void reload()} className={`${secondaryButton} mt-4`}>
          Try again
        </button>
      </Card>
    );
  }
  if (!snapshot) {
    return (
      <div className="flex items-center gap-2 py-16 text-sm text-navy-700/60">
        <Loader2 size={16} className="animate-spin" /> Loading HR...
      </div>
    );
  }

  const value: HrContextValue = {
    snapshot,
    reload,
    putEmployee: (e) =>
      setSnapshot((s) => {
        if (!s) return s;
        const others = s.employees.filter((x) => x.id !== e.id);
        return { ...s, employees: [...others, e].sort((a, b) => a.firstName.localeCompare(b.firstName)) };
      }),
    setEmployees: (list) => setSnapshot((s) => (s ? { ...s, employees: list } : s)),
    setSettings: (settings) => setSnapshot((s) => (s ? { ...s, settings } : s)),
  };
  return <HrContext.Provider value={value}>{children}</HrContext.Provider>;
}
