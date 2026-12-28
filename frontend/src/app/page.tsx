"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { HealthBadge } from "@/components/StatusPill";
import { getAudits, getHealth, getProperties } from "@/lib/api";
import { formatDate, formatINR } from "@/lib/format";
import type {
  AuditSummaryCard,
  HealthResponse,
  PropertySummary,
} from "@/types/audit";

export default function DashboardPage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [properties, setProperties] = useState<PropertySummary[]>([]);
  const [audits, setAudits] = useState<AuditSummaryCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [healthRes, propsRes, auditsRes] = await Promise.allSettled([
        getHealth(),
        getProperties(),
        getAudits(),
      ]);

      if (healthRes.status === "fulfilled") {
        setHealth(healthRes.value);
      }
      if (propsRes.status === "fulfilled") {
        setProperties(propsRes.value.items ?? []);
      }
      if (auditsRes.status === "fulfilled") {
        setAudits(auditsRes.value.items ?? []);
      }

      if (
        healthRes.status === "rejected" &&
        propsRes.status === "rejected" &&
        auditsRes.status === "rejected"
      ) {
        setError(
          "Could not reach the audit API on port 8000. Check that the backend service is running."
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load dashboard data."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const totalQuoted = audits.reduce(
    (sum, a) => sum + (Number(a.quoted_total) || 0),
    0
  );
  const totalFlagged = audits.reduce(
    (sum, a) => sum + (Number(a.flagged_amount) || 0),
    0
  );

  const featuredHyd =
    audits.find(
      (a) =>
        a.audit_id.toLowerCase() === "hyd-001" ||
        a.property_id.toUpperCase() === "HYD-001"
    ) ?? null;

  return (
    <div className="space-y-6">
      {/* Task Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#143A2E]">
            Property audits
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Compare repair quotations against Telangana Schedule of Rates and
            inspection photos.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Link
            href="/live"
            className="inline-flex items-center justify-center rounded-xl bg-[#143A2E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0F2D24] transition-colors min-h-[44px]"
          >
            Start live walkthrough
          </Link>
          <Link
            href="/audits/hyd-001"
            className="inline-flex items-center justify-center rounded-xl border border-[#143A2E] bg-white px-4 py-2.5 text-sm font-semibold text-[#143A2E] hover:bg-emerald-50 transition-colors min-h-[44px]"
          >
            Open HYD-001 audit
          </Link>
          <Link
            href="/audits/new"
            className="inline-flex items-center justify-center rounded-xl border border-[#E2E5DF] bg-white px-4 py-2.5 text-sm font-semibold text-[#143A2E] hover:bg-[#F7F7F4] transition-colors min-h-[44px]"
          >
            Start new audit
          </Link>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <div>
            <h2 className="text-sm font-semibold">API connection failed</h2>
            <p className="text-xs text-rose-800 mt-1">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="inline-flex items-center justify-center rounded-lg bg-rose-700 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800 min-h-[44px] self-start sm:self-center"
          >
            Retry loading dashboard
          </button>
        </div>
      )}

      {/* Active HYD-001 Audit Summary */}
      <section className="rounded-2xl border border-[#E2E5DF] bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span className="font-mono font-semibold text-[#143A2E]">
                HYD-001
              </span>
              <span>·</span>
              <span>Hyderabad, GHMC (+40% labour)</span>
              <span>·</span>
              <span className="text-amber-800 font-medium">
                Synthetic demo benchmark
              </span>
            </div>

            <h2 className="text-lg font-semibold text-[#18231F]">
              {featuredHyd?.property_name ??
                "Banjara Hills 2BHK — Unit 4B"}
            </h2>

            <p className="text-sm text-slate-600 max-w-2xl">
              5-line contractor repair quote audited against Telangana SoR
              2026–27 with before/after wall photos and an editable contractor
              clarification draft.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-4 sm:gap-6 border-t border-[#E2E5DF] pt-4 lg:border-t-0 lg:pt-0 lg:border-l lg:pl-6 shrink-0 tabular-nums">
            <div>
              <p className="text-xs text-slate-500">Quoted</p>
              <p className="mt-1 text-base sm:text-lg font-semibold text-[#18231F]">
                {featuredHyd ? formatINR(featuredHyd.quoted_total) : "₹30,000.00"}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">SoR reference</p>
              <p className="mt-1 text-base sm:text-lg font-semibold text-[#143A2E]">
                {featuredHyd
                  ? formatINR(featuredHyd.verified_reference_total)
                  : "—"}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Flagged</p>
              <p className="mt-1 text-base sm:text-lg font-semibold text-rose-700">
                {featuredHyd ? formatINR(featuredHyd.flagged_amount) : "—"}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Portfolio Totals Ledger */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl border border-[#E2E5DF] bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-600">Properties</p>
          <p className="mt-2 text-2xl font-semibold text-[#143A2E] tabular-nums">
            {loading ? "—" : properties.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">Monitored units</p>
        </div>

        <div className="rounded-xl border border-[#E2E5DF] bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-600">Audits</p>
          <p className="mt-2 text-2xl font-semibold text-[#18231F] tabular-nums">
            {loading ? "—" : audits.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">Completed runs</p>
        </div>

        <div className="rounded-xl border border-[#E2E5DF] bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-600">Total quoted</p>
          <p className="mt-2 text-xl sm:text-2xl font-semibold text-[#18231F] tabular-nums truncate">
            {loading ? "—" : formatINR(totalQuoted)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Contractor estimates</p>
        </div>

        <div className="rounded-xl border border-[#E2E5DF] bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-600">Flagged amount</p>
          <p className="mt-2 text-xl sm:text-2xl font-semibold text-amber-800 tabular-nums truncate">
            {loading ? "—" : formatINR(totalFlagged)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Needs clarification</p>
        </div>
      </section>

      {/* Two-Column Lower Grid: Properties & Recent Audits */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Property List */}
        <section className="rounded-2xl border border-[#E2E5DF] bg-white p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#E2E5DF]">
            <div>
              <h2 className="text-base font-semibold text-[#143A2E]">
                Properties
              </h2>
              <p className="text-xs text-slate-500">
                Baseline photos and inspection history
              </p>
            </div>
            <Link
              href="/properties"
              className="text-sm font-medium text-[#143A2E] hover:underline py-2 px-1"
            >
              View all
            </Link>
          </div>

          <div className="mt-4 space-y-3 flex-1">
            {loading ? (
              <div className="space-y-3 animate-pulse">
                {[0, 1].map((i) => (
                  <div
                    key={i}
                    className="h-24 rounded-xl bg-[#F7F7F4] border border-[#E2E5DF]"
                  />
                ))}
              </div>
            ) : properties.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#E2E5DF] p-6 text-center">
                <p className="text-sm font-medium text-slate-700">
                  No properties added yet
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Add a flat or villa to track inspection history.
                </p>
                <Link
                  href="/properties"
                  className="mt-3 inline-flex items-center justify-center rounded-lg bg-[#143A2E] px-4 py-2 text-xs font-semibold text-white min-h-[44px]"
                >
                  Add property
                </Link>
              </div>
            ) : (
              properties.map((prop) => (
                <Link
                  key={prop.property_id}
                  href={`/properties/${encodeURIComponent(prop.property_id)}`}
                  className="block rounded-xl border border-[#E2E5DF] bg-[#F7F7F4]/50 p-4 hover:border-[#143A2E]/40 hover:bg-[#F7F7F4] transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap text-xs text-slate-500">
                        <span className="font-mono font-semibold text-[#143A2E]">
                          {prop.property_id}
                        </span>
                        <span>
                          {prop.city} · {prop.zone}
                        </span>
                      </div>
                      <h3 className="mt-1 text-sm font-semibold text-[#18231F] truncate">
                        {prop.name}
                      </h3>
                      <p className="mt-1 text-xs text-slate-600 truncate">
                        Rooms: {prop.rooms?.join(", ") || "General"}
                      </p>
                    </div>
                    <HealthBadge status={prop.health_status} />
                  </div>
                </Link>
              ))
            )}
          </div>
        </section>

        {/* Recent Audits */}
        <section className="rounded-2xl border border-[#E2E5DF] bg-white p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#E2E5DF]">
            <div>
              <h2 className="text-base font-semibold text-[#143A2E]">
                Recent audits
              </h2>
              <p className="text-xs text-slate-500">
                Select an audit to review photos, pricing, and drafts
              </p>
            </div>
            <Link
              href="/audits/new"
              className="text-sm font-medium text-[#143A2E] hover:underline py-2 px-1"
            >
              Start new audit
            </Link>
          </div>

          <div className="mt-4 space-y-3 flex-1">
            {loading ? (
              <div className="space-y-3 animate-pulse">
                {[0, 1].map((i) => (
                  <div
                    key={i}
                    className="h-24 rounded-xl bg-[#F7F7F4] border border-[#E2E5DF]"
                  />
                ))}
              </div>
            ) : audits.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#E2E5DF] p-6 text-center">
                <p className="text-sm font-medium text-slate-700">
                  No audits recorded yet
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Open the HYD-001 demo or start a new audit.
                </p>
                <Link
                  href="/audits/hyd-001"
                  className="mt-3 inline-flex items-center justify-center rounded-lg bg-[#143A2E] px-4 py-2 text-xs font-semibold text-white min-h-[44px]"
                >
                  Open HYD-001 audit
                </Link>
              </div>
            ) : (
              audits.map((a) => (
                <Link
                  key={a.audit_id}
                  href={`/audits/${encodeURIComponent(a.audit_id)}`}
                  className="block rounded-xl border border-[#E2E5DF] bg-[#F7F7F4]/50 p-4 hover:border-[#143A2E]/40 hover:bg-[#F7F7F4] transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap text-xs text-slate-500">
                        <span className="font-mono font-semibold text-[#143A2E]">
                          {a.audit_id}
                        </span>
                        <span>{a.property_id}</span>
                        {a.created_at && (
                          <span>· {formatDate(a.created_at)}</span>
                        )}
                      </div>
                      <h3 className="mt-1 text-sm font-semibold text-[#18231F] truncate">
                        {a.property_name}
                      </h3>
                    </div>
                    {a.arithmetic_valid === false ? (
                      <span className="shrink-0 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-xs font-medium text-rose-800">
                        Math error
                      </span>
                    ) : (
                      <span className="shrink-0 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                        Verified
                      </span>
                    )}
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2 pt-2.5 border-t border-[#E2E5DF]/70 text-xs tabular-nums">
                    <div>
                      <span className="text-slate-500 block">Quoted</span>
                      <span className="font-semibold text-slate-900">
                        {formatINR(a.quoted_total)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">SoR ref</span>
                      <span className="font-semibold text-[#143A2E]">
                        {formatINR(a.verified_reference_total)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Flagged</span>
                      <span className="font-semibold text-amber-800">
                        {formatINR(a.flagged_amount)}
                      </span>
                    </div>
                  </div>
                </Link>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Quiet Runtime Metadata Footer */}
      {health && (
        <p className="text-xs text-slate-500 tabular-nums">
          Reference database: {health.sor_records_loaded} Telangana SoR records (
          {health.sor_record_status}) · Verified with Python Decimal · Models:{" "}
          {health.orchestrator_model} / {health.subagent_model}
        </p>
      )}
    </div>
  );
}
