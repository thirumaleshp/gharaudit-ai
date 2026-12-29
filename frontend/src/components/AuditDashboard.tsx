"use client";

import { useCallback, useEffect, useState } from "react";
import { getStoredOwner } from "@/lib/auth";
import type {
  DemoAuditResponse,
  HealthResponse,
  LineAuditItem,
  PricingStatus,
} from "@/types/audit";

function formatINR(value: string | null | undefined): string {
  if (value === null || value === undefined || value === "") {
    return "—";
  }
  const num = Number(value);
  if (Number.isNaN(num)) {
    return value;
  }
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

function formatSignedINR(value: string | null | undefined): string {
  if (value === null || value === undefined || value === "") {
    return "—";
  }
  const num = Number(value);
  if (Number.isNaN(num)) {
    return value;
  }
  const sign = num > 0 ? "+" : "";
  return `${sign}${formatINR(String(num))}`;
}

function formatSignedPercent(value: string | null | undefined): string {
  if (value === null || value === undefined || value === "") {
    return "—";
  }
  const num = Number(value);
  if (Number.isNaN(num)) {
    return value;
  }
  const sign = num > 0 ? "+" : "";
  return `${sign}${num.toFixed(1)}%`;
}

function formatNumber(value: string | null | undefined): string {
  if (value === null || value === undefined || value === "") {
    return "—";
  }
  const num = Number(value);
  if (Number.isNaN(num)) {
    return value;
  }
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 2,
  }).format(num);
}

const STATUS_META: Record<
  PricingStatus,
  { label: string; badgeClass: string }
> = {
  within_reference_range: {
    label: "Within Range",
    badgeClass:
      "bg-emerald-50 text-emerald-800 border border-emerald-200",
  },
  above_reference_range: {
    label: "Above Range",
    badgeClass:
      "bg-orange-50 text-orange-800 border border-orange-200",
  },
  below_reference_range: {
    label: "Below Range",
    badgeClass:
      "bg-sky-50 text-sky-800 border border-sky-200",
  },
  needs_clarification: {
    label: "Needs Clarification",
    badgeClass:
      "bg-white text-amber-800 border border-amber-400",
  },
  unverified: {
    label: "Unverified",
    badgeClass:
      "bg-slate-100 text-slate-700 border border-slate-300",
  },
};

function StatusPill({ status }: { status: PricingStatus }) {
  const meta = STATUS_META[status] ?? STATUS_META.unverified;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap ${meta.badgeClass}`}
    >
      {meta.label}
    </span>
  );
}

function LoadingSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="h-16 rounded-xl bg-white border border-[#E2E5DF]" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-32 rounded-xl bg-white border border-[#E2E5DF] p-5"
          >
            <div className="h-3 w-24 rounded bg-slate-200 mb-3" />
            <div className="h-7 w-36 rounded bg-slate-200 mb-2" />
            <div className="h-3 w-32 rounded bg-slate-100" />
          </div>
        ))}
      </div>
      <div className="h-14 rounded-xl bg-white border border-[#E2E5DF]" />
      <div className="h-80 rounded-xl bg-white border border-[#E2E5DF]" />
    </div>
  );
}

export default function AuditDashboard() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [audit, setAudit] = useState<DemoAuditResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDashboardData = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const [healthRes, auditRes] = await Promise.all([
        fetch("/api/health", { cache: "no-store" }),
        fetch("/api/v1/demo/hyd-001", { cache: "no-store" }),
      ]);

      if (!healthRes.ok && !auditRes.ok) {
        throw new Error(
          `Backend API returned HTTP ${auditRes.status}. Ensure the FastAPI service is running on port 8000.`
        );
      }

      if (healthRes.ok) {
        const healthData: HealthResponse = await healthRes.json();
        setHealth(healthData);
      }

      if (!auditRes.ok) {
        throw new Error(
          `Could not load demo audit HYD-001 (HTTP ${auditRes.status}).`
        );
      }

      const auditData: DemoAuditResponse = await auditRes.json();
      setAudit(auditData);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Unable to reach GharAudit AI backend.";
      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchDashboardData();
  }, [fetchDashboardData]);

  const reportAuditId =
    (audit as (DemoAuditResponse & { audit_id?: string }) | null)?.audit_id ??
    audit?.property_id?.toLowerCase() ??
    "hyd-001";

  return (
    <div className="min-h-screen bg-[#F7F7F4] text-[#18231F]">
      {/* Primary Forest Green Header */}
      <header className="bg-[#143A2E] text-white border-b border-[#0E2B22]">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="space-y-1.5">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 border border-white/20 text-sm font-bold tracking-tight">
                  GA
                </div>
                <div>
                  <div className="flex items-baseline gap-2.5 flex-wrap">
                    <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
                      GharAudit AI
                    </h1>
                    <span className="text-xs font-medium uppercase tracking-widest text-emerald-200/90">
                      Inspect. Verify. Protect.
                    </span>
                  </div>
                </div>
              </div>
              <p className="text-sm text-emerald-100/90 max-w-2xl">
                Gemini understands the evidence. Python verifies the numbers.
                The owner makes the decision.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 self-start">
              {audit && (
                <a
                  href={`/api/v1/audits/${encodeURIComponent(reportAuditId)}/report.pdf?owner_id=${encodeURIComponent(getStoredOwner().owner_id)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-[#F7F7F4] px-4 py-2.5 text-xs font-semibold text-[#143A2E] border border-[#E2E5DF] hover:bg-white transition-colors min-h-[44px]"
                >
                  <svg
                    className="h-4 w-4 shrink-0"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M12 3v12" />
                    <path d="M7 10l5 5 5-5" />
                    <path d="M5 21h14" />
                  </svg>
                  <span>Download PDF Report</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => void fetchDashboardData()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2.5 text-xs font-medium text-white border border-white/20 hover:bg-white/20 disabled:opacity-50 transition-colors min-h-[44px]"
              >
                <span>{loading ? "Refreshing..." : "Refresh Audit"}</span>
              </button>
            </div>
          </div>

          {/* Live /api/health Model Routing & Engine Badges */}
          <div className="mt-5 flex flex-wrap items-center gap-2 pt-4 border-t border-white/15">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-white/10 px-2.5 py-1 text-xs font-medium text-emerald-50 border border-white/15">
              <span
                className={`h-2 w-2 rounded-full ${
                  health ? "bg-emerald-400" : error ? "bg-rose-400" : "bg-amber-300"
                }`}
              />
              <span>
                Orchestrator:{" "}
                <strong className="font-semibold">
                  {health?.orchestrator_model ?? "gemini-4-neon"}
                </strong>{" "}
                · {health?.orchestrator_thinking_level ?? "MEDIUM"}
              </span>
            </span>

            <span className="inline-flex items-center rounded-md bg-white/10 px-2.5 py-1 text-xs font-medium text-emerald-50 border border-white/15">
              Subagents:{" "}
              <strong className="font-semibold ml-1">
                {health?.subagent_model ?? "gemini-4-hydrogen"}
              </strong>{" "}
              · {health?.subagent_thinking_level ?? "HIGH"}
            </span>

            <span className="inline-flex items-center rounded-md bg-white/10 px-2.5 py-1 text-xs font-medium text-emerald-50 border border-white/15">
              Python Pricing: <strong className="font-semibold ml-1">Decimal</strong>
            </span>

            <span className="inline-flex items-center rounded-md bg-amber-400/15 px-2.5 py-1 text-xs font-medium text-amber-100 border border-amber-300/30">
              SoR:{" "}
              <strong className="font-semibold ml-1">
                {health?.sor_record_status ??
                  audit?.sor_record_status ??
                  "synthetic_mvp_benchmark"}
              </strong>
              {health?.sor_records_loaded ? (
                <span className="ml-1.5 text-amber-200/80">
                  ({health.sor_records_loaded} items)
                </span>
              ) : null}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        {/* Error Banner if Backend :8000 is Offline */}
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-900 shadow-sm"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold">
                  Backend Verification Service Unavailable
                </h2>
                <p className="mt-1 text-xs text-rose-800">{error}</p>
                <p className="mt-1 text-xs text-rose-700/90">
                  Start the FastAPI backend on{" "}
                  <code className="rounded bg-rose-100 px-1 py-0.5 font-mono">
                    http://127.0.0.1:8000
                  </code>{" "}
                  and click Retry to load the deterministic HYD-001 audit.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void fetchDashboardData()}
                className="self-start sm:self-center rounded-lg bg-rose-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-800 transition-colors"
              >
                Retry Connection
              </button>
            </div>
          </div>
        )}

        {loading && !audit ? (
          <LoadingSkeleton />
        ) : audit ? (
          <>
            {/* Synthetic Provenance & Property Context Banner */}
            <section className="rounded-xl border border-amber-300/80 bg-amber-50/90 px-4 py-3.5 shadow-sm">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {audit.is_synthetic_demo && (
                      <span className="inline-flex items-center rounded-md bg-amber-200/80 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-950">
                        Synthetic Demo Case
                      </span>
                    )}
                    <span className="inline-flex items-center rounded-md bg-[#143A2E] px-2 py-0.5 text-[11px] font-semibold text-white">
                      {audit.property_id}
                    </span>
                    <span className="text-sm font-semibold text-[#18231F]">
                      {audit.property_name}
                    </span>
                    <span className="text-xs text-slate-600">
                      {audit.city} · {audit.zone}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-amber-950/90">
                    {audit.disclaimer}
                  </p>
                </div>
                <span className="shrink-0 self-start rounded-md border border-amber-300 bg-white/80 px-2.5 py-1 text-[11px] font-mono text-amber-900">
                  {audit.sor_record_status}
                </span>
              </div>
            </section>

            {/* 4 KPI Summary Cards */}
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {/* Card 1: Quoted Total */}
              <div className="rounded-xl border border-[#E2E5DF] bg-white p-5 shadow-sm">
                <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  Quoted Total
                </p>
                <p className="mt-2 text-2xl font-semibold tracking-tight text-[#143A2E] tabular-nums">
                  {formatINR(audit.summary.quoted_total)}
                </p>
                <p className="mt-1.5 text-xs text-slate-600">
                  {audit.summary.total_lines} quoted line items · {audit.currency}
                </p>
              </div>

              {/* Card 2: Verified Reference Total */}
              <div className="rounded-xl border border-[#E2E5DF] bg-white p-5 shadow-sm">
                <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  Verified Reference Total
                </p>
                <p className="mt-2 text-2xl font-semibold tracking-tight text-[#18231F] tabular-nums">
                  {formatINR(audit.summary.verified_reference_total)}
                </p>
                <p className="mt-1.5 text-xs text-slate-600">
                  Telangana SoR + GHMC allowances (matched items)
                </p>
              </div>

              {/* Card 3: Flagged / Needs Review Amount */}
              <div className="rounded-xl border border-[#E2E5DF] bg-white p-5 shadow-sm">
                <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  Flagged / Needs Review
                </p>
                <p className="mt-2 text-2xl font-semibold tracking-tight text-orange-700 tabular-nums">
                  {formatINR(audit.summary.flagged_amount)}
                </p>
                <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
                  Comparable pricing variance:{" "}
                  <span className="font-medium text-slate-800">
                    {formatINR(audit.summary.potential_overcharge_low)} –{" "}
                    {formatINR(audit.summary.potential_overcharge_high)}
                  </span>
                </p>
              </div>

              {/* Card 4: Line Breakdown */}
              <div className="rounded-xl border border-[#E2E5DF] bg-white p-5 shadow-sm">
                <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  Line Breakdown
                </p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-xs font-medium text-emerald-800">
                    Within Range: {audit.summary.within_range_count}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 border border-orange-200 px-2 py-0.5 text-xs font-medium text-orange-800">
                    Above Range: {audit.summary.above_range_count}
                  </span>
                  {audit.summary.below_range_count > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 border border-sky-200 px-2 py-0.5 text-xs font-medium text-sky-800">
                      Below Range: {audit.summary.below_range_count}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 rounded-full bg-white border border-amber-400 px-2 py-0.5 text-xs font-medium text-amber-800">
                    Needs Clarification: {audit.summary.needs_clarification_count}
                  </span>
                  {audit.summary.unverified_count > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-300 px-2 py-0.5 text-xs font-medium text-slate-700">
                      Unverified: {audit.summary.unverified_count}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-xs font-medium text-rose-800">
                    Unsupported: {audit.summary.unsupported_by_evidence_count}
                  </span>
                </div>
              </div>
            </section>

            {/* Arithmetic Verification Strip */}
            <section
              className={`rounded-xl border px-4 py-3.5 shadow-sm ${
                audit.arithmetic_check.is_valid
                  ? "border-emerald-200 bg-white"
                  : "border-rose-300 bg-rose-50/70"
              }`}
            >
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      audit.arithmetic_check.is_valid
                        ? "bg-emerald-100 text-emerald-900"
                        : "bg-rose-100 text-rose-900"
                    }`}
                  >
                    {audit.arithmetic_check.is_valid
                      ? "Arithmetic Verified"
                      : "Arithmetic Discrepancy"}
                  </span>
                  <span className="text-xs text-slate-600">
                    Deterministic Python{" "}
                    <code className="font-mono text-[11px]">Decimal</code>{" "}
                    check on quotation totals
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs tabular-nums">
                  <div>
                    <span className="text-slate-500">Quoted Subtotal: </span>
                    <span className="font-semibold text-slate-900">
                      {formatINR(audit.arithmetic_check.quoted_subtotal)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Computed Subtotal: </span>
                    <span className="font-semibold text-slate-900">
                      {formatINR(audit.arithmetic_check.computed_subtotal)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Quoted Grand Total: </span>
                    <span className="font-semibold text-slate-900">
                      {formatINR(audit.arithmetic_check.quoted_grand_total)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Computed Grand Total: </span>
                    <span className="font-semibold text-[#143A2E]">
                      {formatINR(audit.arithmetic_check.computed_grand_total)}
                    </span>
                  </div>
                </div>
              </div>

              {audit.arithmetic_check.discrepancies.length > 0 && (
                <ul className="mt-2.5 list-disc pl-5 text-xs text-rose-800 space-y-0.5">
                  {audit.arithmetic_check.discrepancies.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              )}
            </section>

            {/* Line-by-Line Audit Table */}
            <section className="rounded-xl border border-[#E2E5DF] bg-white shadow-sm overflow-hidden">
              <div className="flex flex-col gap-1 border-b border-[#E2E5DF] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-base font-semibold text-[#143A2E]">
                    Line-by-Line Quotation Audit — {audit.property_id}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Benchmarked against Telangana SoR with GHMC +40% labour
                    allowance, +13.615% OH&amp;P, and a -15% to +25% reference
                    band.
                  </p>
                </div>
                <span className="text-xs font-medium text-slate-500 tabular-nums">
                  {audit.line_audits.length} line items
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-[#E2E5DF] text-left text-sm">
                  <thead className="bg-[#F7F7F4] text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                    <tr>
                      <th scope="col" className="px-4 py-3">
                        Line ID &amp; Description
                      </th>
                      <th scope="col" className="px-4 py-3 text-right">
                        Quoted Qty &amp; Rate
                      </th>
                      <th scope="col" className="px-4 py-3 text-right">
                        Quoted Total
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Telangana SoR Ref &amp; Effective Rate
                      </th>
                      <th scope="col" className="px-4 py-3 text-right">
                        Reference Band (-15% to +25%)
                      </th>
                      <th scope="col" className="px-4 py-3 text-right">
                        Variance
                      </th>
                      <th scope="col" className="px-4 py-3 text-right">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E5DF] bg-white align-top">
                    {audit.line_audits.map((line: LineAuditItem) => {
                      const varianceNum =
                        line.variance_amount !== null
                          ? Number(line.variance_amount)
                          : null;
                      const varianceColor =
                        varianceNum === null
                          ? "text-slate-400"
                          : varianceNum > 0
                          ? "text-orange-700"
                          : varianceNum < 0
                          ? "text-sky-700"
                          : "text-emerald-700";

                      return (
                        <tr
                          key={line.line_id}
                          className="hover:bg-[#F7F7F4]/60 transition-colors"
                        >
                          {/* Line ID & Description */}
                          <td className="px-4 py-4 max-w-xs">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded bg-[#143A2E]/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#143A2E]">
                                {line.line_id}
                              </span>
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700">
                                {line.room}
                              </span>
                              {!line.evidence_supported && (
                                <span className="inline-flex items-center rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-[11px] font-medium text-rose-800">
                                  Unsupported by photos
                                </span>
                              )}
                            </div>
                            <p className="mt-1.5 font-medium text-slate-900">
                              {line.description}
                            </p>
                            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                              {line.explanation}
                            </p>
                            {line.evidence_note && (
                              <p
                                className={`mt-1 text-[11px] ${
                                  line.evidence_supported
                                    ? "text-emerald-800/90"
                                    : "text-rose-700"
                                }`}
                              >
                                Evidence: {line.evidence_note}
                              </p>
                            )}
                          </td>

                          {/* Quoted Qty & Rate */}
                          <td className="px-4 py-4 text-right whitespace-nowrap tabular-nums">
                            <div className="font-medium text-slate-900">
                              {formatNumber(line.quoted_quantity)}{" "}
                              <span className="text-xs text-slate-500">
                                {line.quoted_unit}
                              </span>
                            </div>
                            <div className="mt-0.5 text-xs text-slate-600">
                              @ {formatINR(line.quoted_unit_rate)} /{" "}
                              {line.quoted_unit}
                            </div>
                            {line.converted_quantity && line.sor_unit && (
                              <div className="mt-0.5 text-[11px] text-slate-400">
                                ≈ {formatNumber(line.converted_quantity)}{" "}
                                {line.sor_unit}
                              </div>
                            )}
                          </td>

                          {/* Quoted Total */}
                          <td className="px-4 py-4 text-right whitespace-nowrap font-semibold text-slate-900 tabular-nums">
                            {formatINR(line.quoted_line_total)}
                          </td>

                          {/* Telangana SoR Ref & Effective Rate */}
                          <td className="px-4 py-4 max-w-xs">
                            {line.sor_item_code ? (
                              <div className="space-y-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-mono text-xs font-semibold text-[#143A2E]">
                                    {line.sor_item_code}
                                  </span>
                                  <span className="text-xs font-medium text-slate-800 tabular-nums">
                                    {formatINR(line.effective_sor_unit_rate)} /{" "}
                                    {line.sor_unit}
                                  </span>
                                </div>
                                {line.sor_description && (
                                  <p className="text-xs text-slate-600">
                                    {line.sor_description}
                                  </p>
                                )}
                                <p className="text-[11px] text-slate-500 tabular-nums">
                                  Base {formatINR(line.sor_base_rate)} + GHMC
                                  (+40% lab){" "}
                                  {formatINR(line.ghmc_labour_allowance)} +
                                  OH&amp;P (+13.615%){" "}
                                  {formatINR(line.overheads_profit_allowance)}
                                </p>
                              </div>
                            ) : (
                              <span className="text-xs italic text-slate-500">
                                No direct SoR match — lump-sum / unitemized
                              </span>
                            )}
                          </td>

                          {/* Reference Band (-15% to +25%) */}
                          <td className="px-4 py-4 text-right whitespace-nowrap tabular-nums">
                            {line.reference_total ? (
                              <div>
                                <div className="text-xs font-semibold text-slate-900">
                                  Ref: {formatINR(line.reference_total)}
                                </div>
                                <div className="mt-0.5 text-[11px] text-slate-500">
                                  {formatINR(line.band_low)} –{" "}
                                  {formatINR(line.band_high)}
                                </div>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>

                          {/* Variance */}
                          <td className="px-4 py-4 text-right whitespace-nowrap tabular-nums">
                            {line.variance_amount !== null ? (
                              <div className={`font-semibold ${varianceColor}`}>
                                {formatSignedINR(line.variance_amount)}
                                <div className="text-xs font-medium">
                                  {formatSignedPercent(line.variance_percent)}
                                </div>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>

                          {/* Status Pill */}
                          <td className="px-4 py-4 text-right whitespace-nowrap">
                            <StatusPill status={line.pricing_status} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Demo Media & Evidence Artifacts Strip */}
            <section className="rounded-xl border border-[#E2E5DF] bg-white px-5 py-4 shadow-sm">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                    HYD-001 Demo Evidence Pack
                  </h3>
                  <p className="text-xs text-slate-500">
                    Synthetic inspection images and contractor quotation PDFs
                    served by the backend.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <a
                    href={audit.media.baseline_wall_url}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg border border-[#E2E5DF] bg-[#F7F7F4] px-2.5 py-1 font-medium text-[#143A2E] hover:bg-emerald-50 transition-colors"
                  >
                    Baseline Wall
                  </a>
                  <a
                    href={audit.media.current_wall_url}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg border border-[#E2E5DF] bg-[#F7F7F4] px-2.5 py-1 font-medium text-[#143A2E] hover:bg-emerald-50 transition-colors"
                  >
                    Current Wall
                  </a>
                  <a
                    href={audit.media.blurry_fixture_url}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg border border-[#E2E5DF] bg-[#F7F7F4] px-2.5 py-1 font-medium text-[#143A2E] hover:bg-emerald-50 transition-colors"
                  >
                    Blurry Fixture
                  </a>
                  <a
                    href={audit.media.quotation_pdf_url}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg border border-[#E2E5DF] bg-[#F7F7F4] px-2.5 py-1 font-medium text-[#143A2E] hover:bg-emerald-50 transition-colors"
                  >
                    Quotation PDF
                  </a>
                  <a
                    href={audit.media.bad_math_pdf_url}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg border border-[#E2E5DF] bg-[#F7F7F4] px-2.5 py-1 font-medium text-[#143A2E] hover:bg-emerald-50 transition-colors"
                  >
                    Bad-Math PDF
                  </a>
                </div>
              </div>
            </section>
          </>
        ) : null}
      </main>
    </div>
  );
}
