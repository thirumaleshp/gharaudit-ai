"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import PricingAuditTab from "@/components/audit/PricingAuditTab";
import QuotationReviewTab from "@/components/audit/QuotationReviewTab";
import RepairRequestTab from "@/components/audit/RepairRequestTab";
import VisualComparisonTab from "@/components/audit/VisualComparisonTab";
import { getAuditDetail } from "@/lib/api";
import type { AuditDetail } from "@/types/audit";

type WorkspaceTab = "visual" | "quotation" | "pricing" | "request";

const TABS: { id: WorkspaceTab; label: string; shortLabel: string }[] = [
  { id: "visual", label: "Visual compare", shortLabel: "Visual" },
  { id: "quotation", label: "Quotation review", shortLabel: "Quote" },
  { id: "pricing", label: "Pricing audit", shortLabel: "Pricing" },
  { id: "request", label: "Repair request", shortLabel: "Request" },
];

export default function AuditWorkspacePage() {
  const params = useParams<{ id: string }>();
  const auditId = decodeURIComponent(params?.id ?? "hyd-001");

  const [audit, setAudit] = useState<AuditDetail | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("pricing");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAudit = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getAuditDetail(auditId);
      setAudit(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load audit workspace."
      );
    } finally {
      setLoading(false);
    }
  }, [auditId]);

  useEffect(() => {
    void loadAudit();
  }, [loadAudit]);

  return (
    <div className="space-y-5">
      {/* Breadcrumb */}
      <div className="flex items-center justify-between gap-2 text-sm text-slate-600">
        <div className="flex items-center gap-2 min-w-0">
          <Link href="/" className="hover:text-[#143A2E] font-medium">
            Dashboard
          </Link>
          <span className="text-slate-400">/</span>
          <span className="font-mono font-semibold text-[#143A2E] truncate">
            {auditId}
          </span>
        </div>
        {audit && (
          <Link
            href={`/properties/${encodeURIComponent(audit.property_id)}`}
            className="text-sm font-medium text-[#143A2E] hover:underline shrink-0"
          >
            Property timeline
          </Link>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <div>
            <h2 className="text-sm font-semibold">Could not load audit</h2>
            <p className="text-xs mt-1">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => void loadAudit()}
            className="rounded-lg bg-rose-700 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800 min-h-[44px]"
          >
            Retry loading audit
          </button>
        </div>
      )}

      {loading ? (
        <div className="space-y-4 animate-pulse">
          <div className="h-24 rounded-2xl bg-white border border-[#E2E5DF]" />
          <div className="h-14 rounded-2xl bg-white border border-[#E2E5DF]" />
          <div className="h-96 rounded-2xl bg-white border border-[#E2E5DF]" />
        </div>
      ) : audit ? (
        <>
          {/* Property Header & Single Synthetic Disclosure */}
          <section className="rounded-2xl border border-[#E2E5DF] bg-white p-4 sm:p-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-baseline sm:justify-between">
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                <span className="font-mono text-xs font-semibold text-[#143A2E]">
                  {audit.property_id}
                </span>
                <h1 className="text-lg font-semibold text-[#18231F]">
                  {audit.property_name}
                </h1>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <span
                  className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium border ${
                    audit.execution_mode === "live_gemini" ||
                    audit.analysis_mode === "live_gemini"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                      : "border-amber-200 bg-amber-50 text-amber-900"
                  }`}
                >
                  {audit.execution_mode === "live_gemini" ||
                  audit.analysis_mode === "live_gemini"
                    ? "Live Gemini 4"
                    : "Synthetic fallback"}
                </span>
                <p className="text-xs text-slate-600">
                  {audit.city} · {audit.zone}
                </p>
              </div>
            </div>

            {(audit.is_synthetic_demo || audit.disclaimer) && (
              <p className="mt-2.5 pt-2.5 border-t border-[#E2E5DF] text-xs text-slate-600 leading-relaxed">
                {audit.is_synthetic_demo && (
                  <strong className="font-semibold text-amber-900">
                    Synthetic demo:{" "}
                  </strong>
                )}
                {audit.disclaimer}
              </p>
            )}
          </section>

          {/* Sticky Mobile-Scrollable 4-Stage Sub-Tabs */}
          <div className="sticky top-16 z-30 -mx-4 px-4 sm:mx-0 sm:px-0 py-2 bg-[#F7F7F4]/95 backdrop-blur-sm">
            <div
              role="tablist"
              aria-label="Audit workflow stages"
              className="flex items-center gap-1.5 overflow-x-auto no-scrollbar rounded-2xl border border-[#E2E5DF] bg-white p-1.5"
            >
              {TABS.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex-1 min-w-fit rounded-xl px-3.5 py-2.5 text-sm sm:text-[15px] font-medium tracking-normal whitespace-nowrap transition-colors min-h-[44px] ${
                      active
                        ? "bg-[#143A2E] text-white"
                        : "text-slate-700 hover:bg-[#F7F7F4] hover:text-[#143A2E]"
                    }`}
                  >
                    <span className="hidden sm:inline">{tab.label}</span>
                    <span className="sm:hidden">{tab.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Stage Content */}
          <div role="tabpanel">
            {activeTab === "visual" && <VisualComparisonTab audit={audit} />}
            {activeTab === "quotation" && (
              <QuotationReviewTab
                audit={audit}
                onAuditUpdated={(updated) => {
                  setAudit(updated);
                }}
              />
            )}
            {activeTab === "pricing" && <PricingAuditTab audit={audit} />}
            {activeTab === "request" && <RepairRequestTab audit={audit} />}
          </div>
        </>
      ) : null}
    </div>
  );
}
