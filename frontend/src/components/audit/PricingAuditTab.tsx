"use client";

import { Fragment, useMemo, useState } from "react";
import { StatusPill } from "@/components/StatusPill";
import {
  formatINR,
  formatNumber,
  formatSignedINR,
  formatSignedPercent,
} from "@/lib/format";
import type {
  AuditDetail,
  LineAuditItem,
  PricingStatus,
  SoRRecord,
} from "@/types/audit";

type StatusFilter = "all" | PricingStatus | "unsupported";

export default function PricingAuditTab({ audit }: { audit: AuditDetail }) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [expandedId, setExpandedId] = useState<string | null>(
    audit.line_audits[0]?.line_id ?? null
  );
  const [showTrace, setShowTrace] = useState(false);

  const sorByCode = useMemo(() => {
    const map = new Map<string, SoRRecord>();
    for (const s of audit.sor_sources ?? []) {
      map.set(s.item_code, s);
    }
    return map;
  }, [audit.sor_sources]);

  const filteredLines = useMemo(() => {
    return audit.line_audits.filter((line) => {
      if (statusFilter === "all") return true;
      if (statusFilter === "unsupported") return !line.evidence_supported;
      return line.pricing_status === statusFilter;
    });
  }, [audit.line_audits, statusFilter]);

  const filteredTotals = useMemo(() => {
    let quoted = 0;
    let reference = 0;
    let matchedCount = 0;
    for (const line of filteredLines) {
      quoted += Number(line.quoted_line_total) || 0;
      if (line.reference_total !== null && line.reference_total !== undefined) {
        reference += Number(line.reference_total) || 0;
        matchedCount += 1;
      }
    }
    return { quoted, reference, matchedCount };
  }, [filteredLines]);

  const toggleExpand = (lineId: string) => {
    setExpandedId((prev) => (prev === lineId ? null : lineId));
  };

  const renderSourceDrawer = (line: LineAuditItem) => {
    const sorRec = line.sor_item_code
      ? sorByCode.get(line.sor_item_code)
      : undefined;
    const sourceUrl =
      line.source_url ||
      sorRec?.source_url ||
      "https://pred.telangana.gov.in/ssr.php";
    const sourcePage =
      line.source_page || sorRec?.source_page || "Telangana SoR 2026–27";

    return (
      <div className="rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E2E5DF]">
          <span className="font-semibold text-[#143A2E]">
            Telangana SoR 2026–27 source reference
          </span>
          <a
            href={sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="font-medium text-[#143A2E] hover:underline"
          >
            {sourcePage} (pred.telangana.gov.in)
          </a>
        </div>

        {line.sor_item_code ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
            <div className="rounded-lg bg-white border border-[#E2E5DF] p-3">
              <span className="text-slate-500 block">SoR code &amp; base rate</span>
              <span className="font-mono font-semibold text-[#143A2E] mt-0.5 block">
                {line.sor_item_code}
              </span>
              <span className="text-slate-700">
                Base: {formatINR(line.sor_base_rate)} / {line.sor_unit}
              </span>
            </div>

            <div className="rounded-lg bg-white border border-[#E2E5DF] p-3">
              <span className="text-slate-500 block">GHMC +40% labour</span>
              <span className="font-semibold text-slate-900 mt-0.5 block">
                +{formatINR(line.ghmc_labour_allowance)}
              </span>
              <span className="text-slate-500">Zone: {audit.zone}</span>
            </div>

            <div className="rounded-lg bg-white border border-[#E2E5DF] p-3">
              <span className="text-slate-500 block">OH&amp;P (+13.615%)</span>
              <span className="font-semibold text-slate-900 mt-0.5 block">
                +{formatINR(line.overheads_profit_allowance)}
              </span>
              <span className="text-slate-500">
                Effective: {formatINR(line.effective_sor_unit_rate)} /{" "}
                {line.sor_unit}
              </span>
            </div>

            <div className="rounded-lg bg-white border border-[#E2E5DF] p-3">
              <span className="text-slate-500 block">
                Reference band (-15% to +25%)
              </span>
              <span className="font-semibold text-[#143A2E] mt-0.5 block">
                Ref: {formatINR(line.reference_total)}
              </span>
              <span className="text-slate-600">
                {formatINR(line.band_low)} – {formatINR(line.band_high)}
              </span>
            </div>
          </div>
        ) : (
          <div className="rounded-lg bg-white border border-amber-200 p-3 text-amber-900">
            No direct Telangana SoR item matched this bundled or lump-sum line.
            Ask the contractor for itemized quantities, units, and rates.
          </div>
        )}

        {line.sor_description && (
          <p className="text-slate-700">
            <strong className="text-slate-900">SoR item:</strong>{" "}
            {line.sor_description}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E2E5DF]">
          <span
            className={`font-semibold ${
              line.evidence_supported ? "text-emerald-800" : "text-rose-800"
            }`}
          >
            {line.evidence_supported
              ? "Supported by inspection photos:"
              : "Unsupported by submitted photos:"}
          </span>
          <span className="text-slate-600">{line.evidence_note}</span>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* 4 KPI Summary Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl border border-[#E2E5DF] bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-600">Quoted total</p>
          <p className="mt-1.5 text-lg sm:text-2xl break-words font-semibold text-[#143A2E] tabular-nums">
            {formatINR(audit.summary.quoted_total)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {audit.summary.total_lines} line items
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E5DF] bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-600">
            Verified SoR reference
          </p>
          <p className="mt-1.5 text-lg sm:text-2xl break-words font-semibold text-[#18231F] tabular-nums">
            {formatINR(audit.summary.verified_reference_total)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Matched items ({audit.zone})
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E5DF] bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-600">Flagged amount</p>
          <p className="mt-1.5 text-lg sm:text-2xl break-words font-semibold text-rose-700 tabular-nums">
            {formatINR(audit.summary.flagged_amount)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Est. variance {formatINR(audit.summary.potential_overcharge_low)} –{" "}
            {formatINR(audit.summary.potential_overcharge_high)}
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E5DF] bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-600">Line status</p>
          <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs tabular-nums">
            <div className="flex items-center justify-between">
              <dt className="text-slate-600">Within</dt>
              <dd className="font-semibold text-emerald-800">
                {audit.summary.within_range_count}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-600">Above</dt>
              <dd className="font-semibold text-rose-700">
                {audit.summary.above_range_count}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-600">Clarify</dt>
              <dd className="font-semibold text-amber-800">
                {audit.summary.needs_clarification_count}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-600">No photo</dt>
              <dd className="font-semibold text-slate-700">
                {audit.summary.unsupported_by_evidence_count}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Arithmetic Verification Strip */}
      <section
        className={`rounded-2xl border p-4 ${
          audit.arithmetic_check.is_valid
            ? "border-[#E2E5DF] bg-white"
            : "border-rose-300 bg-rose-50"
        }`}
      >
        <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-2 flex-wrap text-sm">
            <span
              className={`font-semibold ${
                audit.arithmetic_check.is_valid
                  ? "text-[#143A2E]"
                  : "text-rose-900"
              }`}
            >
              {audit.arithmetic_check.is_valid
                ? "Arithmetic verified"
                : "Arithmetic discrepancy detected"}
            </span>
            <span className="text-xs text-slate-500">
              (Python Decimal check)
            </span>
          </div>

          <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs tabular-nums">
            <span className="text-slate-600">
              Quoted total:{" "}
              <strong className="text-slate-900">
                {formatINR(audit.arithmetic_check.quoted_grand_total)}
              </strong>
            </span>
            <span className="text-slate-600">
              Computed total:{" "}
              <strong className="text-[#143A2E]">
                {formatINR(audit.arithmetic_check.computed_grand_total)}
              </strong>
            </span>
          </div>
        </div>

        {audit.arithmetic_check.discrepancies.length > 0 && (
          <ul className="mt-3 list-disc pl-5 text-xs text-rose-900 space-y-1">
            {audit.arithmetic_check.discrepancies.map((d, idx) => (
              <li key={idx}>{d}</li>
            ))}
          </ul>
        )}
      </section>

      {/* Filter Bar + Reconciled Filtered Totals */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 lg:pb-0">
          {(
            [
              { id: "all", label: `All (${audit.line_audits.length})` },
              {
                id: "above_reference_range",
                label: `Above range (${audit.summary.above_range_count})`,
              },
              {
                id: "needs_clarification",
                label: `Needs clarification (${audit.summary.needs_clarification_count})`,
              },
              {
                id: "within_reference_range",
                label: `Within range (${audit.summary.within_range_count})`,
              },
              {
                id: "unsupported",
                label: `No photo (${audit.summary.unsupported_by_evidence_count})`,
              },
            ] as const
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setStatusFilter(pill.id)}
              className={`rounded-full px-3.5 py-2 text-xs font-medium whitespace-nowrap transition-colors min-h-[44px] tabular-nums ${
                statusFilter === pill.id
                  ? "bg-[#143A2E] text-white"
                  : "bg-white text-slate-700 border border-[#E2E5DF] hover:bg-[#F7F7F4]"
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        <div
          aria-live="polite"
          className="rounded-xl border border-[#E2E5DF] bg-white px-3.5 py-2 text-xs text-slate-700 tabular-nums flex flex-wrap items-center gap-x-3 gap-y-1 shrink-0"
        >
          <span>
            Showing{" "}
            <strong className="text-[#18231F]">{filteredLines.length}</strong> of{" "}
            <strong className="text-[#18231F]">
              {audit.line_audits.length}
            </strong>{" "}
            lines
          </span>
          <span className="text-slate-300">|</span>
          <span>
            Subtotal:{" "}
            <strong className="text-[#143A2E]">
              {formatINR(filteredTotals.quoted)}
            </strong>
          </span>
          {statusFilter !== "all" && filteredTotals.matchedCount > 0 && (
            <>
              <span className="text-slate-300">|</span>
              <span>
                SoR ref:{" "}
                <strong className="text-[#18231F]">
                  {formatINR(filteredTotals.reference)}
                </strong>
              </span>
            </>
          )}
        </div>
      </div>

      {/* Empty Filter State */}
      {filteredLines.length === 0 && (
        <div className="rounded-2xl border border-dashed border-[#E2E5DF] bg-white p-6 text-center text-sm text-slate-600">
          No line items match this filter.
        </div>
      )}

      {/* Mobile Stacked Cards (< md) */}
      <div className="md:hidden space-y-3">
        {filteredLines.map((line) => {
          const isOpen = expandedId === line.line_id;
          return (
            <article
              key={line.line_id}
              className="rounded-2xl border border-[#E2E5DF] bg-white overflow-hidden"
            >
              <button
                type="button"
                onClick={() => toggleExpand(line.line_id)}
                className="w-full p-4 text-left space-y-2.5 focus:outline-none"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap text-xs text-slate-600">
                    <span className="font-mono font-semibold text-[#143A2E]">
                      {line.line_id}
                    </span>
                    <span>{line.room}</span>
                    {!line.evidence_supported && (
                      <span className="font-medium text-rose-700">
                        · No photo
                      </span>
                    )}
                  </div>
                  <StatusPill status={line.pricing_status} compact />
                </div>

                <p className="text-sm font-semibold text-[#18231F]">
                  {line.description}
                </p>

                <div className="grid grid-cols-3 gap-2 pt-1 text-xs tabular-nums">
                  <div>
                    <span className="text-slate-500 block">Quoted</span>
                    <span className="font-semibold text-slate-900">
                      {formatINR(line.quoted_line_total)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">SoR ref</span>
                    <span className="font-semibold text-[#143A2E]">
                      {formatINR(line.reference_total)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Variance</span>
                    <span
                      className={`font-semibold ${
                        Number(line.variance_amount) > 0
                          ? "text-rose-700"
                          : "text-emerald-700"
                      }`}
                    >
                      {formatSignedPercent(line.variance_percent)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[#E2E5DF] text-xs text-[#143A2E] tabular-nums">
                  <span className="text-slate-600">
                    {formatNumber(line.quoted_quantity)} {line.quoted_unit} @{" "}
                    {formatINR(line.quoted_unit_rate)}
                  </span>
                  <span className="font-medium">
                    {isOpen ? "Hide source" : "View source"}
                  </span>
                </div>
              </button>

              {isOpen && (
                <div className="px-4 pb-4 space-y-2">
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {line.explanation}
                  </p>
                  {renderSourceDrawer(line)}
                </div>
              )}
            </article>
          );
        })}
      </div>

      {/* Desktop Table (>= md) */}
      {filteredLines.length > 0 && (
        <div className="hidden md:block rounded-2xl border border-[#E2E5DF] bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#E2E5DF] text-left text-sm">
              <thead className="bg-[#F7F7F4] text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-4 py-3">Line item</th>
                  <th className="px-4 py-3 text-right">Qty &amp; rate</th>
                  <th className="px-4 py-3 text-right">Quoted total</th>
                  <th className="px-4 py-3 text-right">SoR reference band</th>
                  <th className="px-4 py-3 text-right">Variance</th>
                  <th className="px-4 py-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E5DF] bg-white align-top">
                {filteredLines.map((line) => {
                  const isOpen = expandedId === line.line_id;
                  const varianceNum =
                    line.variance_amount !== null
                      ? Number(line.variance_amount)
                      : null;

                  return (
                    <Fragment key={line.line_id}>
                      <tr
                        onClick={() => toggleExpand(line.line_id)}
                        className="cursor-pointer hover:bg-[#F7F7F4]/70 transition-colors"
                      >
                        <td className="px-4 py-4 max-w-md">
                          <div className="flex items-center gap-2 flex-wrap text-xs text-slate-600">
                            <span className="font-mono font-semibold text-[#143A2E]">
                              {line.line_id}
                            </span>
                            <span>{line.room}</span>
                            {!line.evidence_supported && (
                              <span className="font-medium text-rose-700">
                                · Unsupported by photos
                              </span>
                            )}
                          </div>
                          <p className="mt-1 font-semibold text-[#18231F]">
                            {line.description}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-600">
                            {line.explanation}
                          </p>
                          <span className="mt-1.5 inline-block text-xs font-medium text-[#143A2E]">
                            {isOpen ? "Hide SoR source" : "View SoR source"}
                          </span>
                        </td>

                        <td className="px-4 py-4 text-right whitespace-nowrap tabular-nums">
                          <div className="font-medium text-slate-900">
                            {formatNumber(line.quoted_quantity)}{" "}
                            <span className="text-xs text-slate-500">
                              {line.quoted_unit}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500">
                            @ {formatINR(line.quoted_unit_rate)}
                          </div>
                        </td>

                        <td className="px-4 py-4 text-right whitespace-nowrap font-semibold text-slate-900 tabular-nums">
                          {formatINR(line.quoted_line_total)}
                        </td>

                        <td className="px-4 py-4 text-right whitespace-nowrap tabular-nums">
                          {line.reference_total ? (
                            <div>
                              <div className="text-xs font-semibold text-[#143A2E]">
                                {formatINR(line.reference_total)}
                              </div>
                              <div className="text-xs text-slate-500">
                                {formatINR(line.band_low)} –{" "}
                                {formatINR(line.band_high)}
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>

                        <td className="px-4 py-4 text-right whitespace-nowrap tabular-nums">
                          {varianceNum !== null ? (
                            <div
                              className={`font-semibold ${
                                varianceNum > 0
                                  ? "text-rose-700"
                                  : varianceNum < 0
                                  ? "text-sky-700"
                                  : "text-emerald-700"
                              }`}
                            >
                              {formatSignedINR(line.variance_amount)}
                              <div className="text-xs font-medium">
                                {formatSignedPercent(line.variance_percent)}
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>

                        <td className="px-4 py-4 text-right whitespace-nowrap">
                          <StatusPill status={line.pricing_status} />
                        </td>
                      </tr>

                      {isOpen && (
                        <tr>
                          <td colSpan={6} className="px-4 pb-4 pt-0 bg-white">
                            {renderSourceDrawer(line)}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Expandable Audit Execution Trace */}
      {audit.tool_trace && audit.tool_trace.length > 0 && (
        <section className="rounded-2xl border border-[#E2E5DF] bg-white overflow-hidden">
          <button
            type="button"
            onClick={() => setShowTrace((prev) => !prev)}
            className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-[#F7F7F4]/60 transition-colors min-h-[52px]"
          >
            <div>
              <h3 className="text-sm font-semibold text-[#143A2E] tabular-nums">
                Audit execution trace ({audit.tool_trace.length} steps)
              </h3>
              <p className="text-xs text-slate-500">
                Review each Gemini and Python Decimal verification step.
              </p>
            </div>
            <span className="text-xs font-medium text-[#143A2E]">
              {showTrace ? "Hide trace" : "Show trace"}
            </span>
          </button>

          {showTrace && (
            <ol className="px-5 pb-5 space-y-2.5 border-t border-[#E2E5DF] pt-4">
              {audit.tool_trace.map((t, idx) => (
                <li
                  key={`${t.tool_name}-${idx}`}
                  className="rounded-xl border border-[#E2E5DF] bg-[#F7F7F4]/70 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-semibold text-[#143A2E] tabular-nums">
                        {t.step ?? idx + 1}.
                      </span>
                      <span className="font-mono font-semibold text-[#18231F]">
                        {t.tool_name}
                      </span>
                      {t.model && (
                        <span className="text-slate-500">· {t.model}</span>
                      )}
                    </div>
                    <p className="text-slate-600">{t.summary}</p>
                  </div>
                  <span className="self-start sm:self-center text-xs font-medium text-emerald-800 capitalize">
                    {t.status || "completed"}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </div>
  );
}
