"use client";

import { type FormEvent, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { loginTestOwner } from "@/lib/api";
import {
  DEMO_OWNER,
  getStoredOwner,
  OWNER_CHANGED_EVENT,
  resetToDemoOwner,
  setStoredOwner,
} from "@/lib/auth";
import type { OwnerProfile } from "@/types/audit";

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "DO";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export default function AuthBar() {
  const [owner, setOwner] = useState<OwnerProfile>(DEMO_OWNER);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
    setOwner(getStoredOwner());
    const sync = () => setOwner(getStoredOwner());
    window.addEventListener(OWNER_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(OWNER_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    if (!trimmedName || !trimmedEmail) {
      setError("Please enter both your name and email.");
      return;
    }

    setSubmitting(true);
    try {
      const profile = await loginTestOwner({
        name: trimmedName,
        email: trimmedEmail,
      });
      setStoredOwner({ ...profile, is_demo: false });
      setOwner({ ...profile, is_demo: false });
      setOpen(false);
      window.location.assign("/");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not sign in right now."
      );
    } finally {
      setSubmitting(false);
    }
  }

  function handleSwitchToDemo() {
    const demo = resetToDemoOwner();
    setOwner(demo);
    setOpen(false);
    window.location.assign("/");
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        className="inline-flex items-center gap-2 rounded-lg bg-white/10 px-2.5 sm:px-3 py-1.5 text-sm font-medium text-white border border-white/20 hover:bg-white/20 transition-colors min-h-[44px] max-w-[190px] sm:max-w-[230px]"
        aria-label="Owner workspace account"
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-400/25 border border-emerald-200/40 text-xs font-semibold text-white">
          {getInitials(owner.name)}
        </span>
        <span className="hidden sm:flex flex-col items-start min-w-0 leading-tight text-left">
          <span className="text-xs font-semibold truncate max-w-[130px]">
            {owner.name}
          </span>
          <span className="text-[10px] text-emerald-200/90">
            {owner.is_demo ? "Demo mode" : "Test owner"}
          </span>
        </span>
        <svg
          className="h-3.5 w-3.5 shrink-0 text-emerald-200/80"
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden="true"
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
            clipRule="evenodd"
          />
        </svg>
      </button>

      {open &&
        mounted &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="owner-auth-title"
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4 backdrop-blur-xs text-[#18231F]"
          >
            <div className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-white border border-[#E2E5DF] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:p-6 shadow-xl max-h-[85dvh] overflow-y-auto space-y-5">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E2E5DF]">
                <div>
                  <h2
                    id="owner-auth-title"
                    className="text-lg font-semibold text-[#143A2E]"
                  >
                    Owner Workspace
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Switch between Demo Mode and a private test owner account.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 min-h-[44px] min-w-[44px] flex items-center justify-center"
                  aria-label="Close workspace modal"
                >
                  ✕
                </button>
              </div>

              {/* Active Workspace Summary */}
              <div className="rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] p-3.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[#18231F] truncate">
                    {owner.name}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      owner.is_demo
                        ? "bg-emerald-100 text-[#143A2E]"
                        : "bg-[#143A2E] text-white"
                    }`}
                  >
                    {owner.is_demo ? "Demo Mode" : "Private Owner"}
                  </span>
                </div>
                <p className="text-xs text-slate-600 truncate">{owner.email}</p>
                <p className="text-[11px] font-mono text-slate-500">
                  ID: {owner.owner_id}
                </p>
              </div>

              {/* Sign in as Test Owner */}
              <form
                onSubmit={(e) => void handleLogin(e)}
                className="space-y-3.5"
              >
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Sign in as Test Owner
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Creates an isolated property list alongside the HYD-001
                    demo.
                  </p>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
                  >
                    {error}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="test-owner-name"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Your Name
                  </label>
                  <input
                    id="test-owner-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., Priya Reddy"
                    className="w-full rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] px-3.5 py-2.5 text-base sm:text-sm text-[#18231F] focus:border-[#143A2E] focus:bg-white focus:outline-none min-h-[44px]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="test-owner-email"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Email
                  </label>
                  <input
                    id="test-owner-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="e.g., priya@example.com"
                    className="w-full rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] px-3.5 py-2.5 text-base sm:text-sm text-[#18231F] focus:border-[#143A2E] focus:bg-white focus:outline-none min-h-[44px]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center rounded-xl bg-[#143A2E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0F2D24] disabled:opacity-50 transition-colors min-h-[44px]"
                >
                  {submitting ? "Signing in..." : "Sign in as Test Owner"}
                </button>
              </form>

              {/* 1-click Demo Owner Reset */}
              {!owner.is_demo && (
                <div className="pt-3 border-t border-[#E2E5DF]">
                  <button
                    type="button"
                    onClick={handleSwitchToDemo}
                    className="w-full inline-flex items-center justify-center rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] px-4 py-2.5 text-sm font-semibold text-[#143A2E] hover:bg-emerald-50 transition-colors min-h-[44px]"
                  >
                    Switch back to Demo Owner (NRI)
                  </button>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
