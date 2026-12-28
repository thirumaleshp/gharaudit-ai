"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getSoRList } from "@/lib/api";
import { formatINR } from "@/lib/format";
import type { SoRListResponse, SoRRecord } from "@/types/audit";

type PartFilter = "all" | "part_iii" | "part_iv" | "composite";

export default function RatesBrowserPage() {
  const [data, setData] = useState<SoRListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [partFilter, setPartFilter] = useState<PartFilter>("all");

  const loadRates = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getSoRList();
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load Telangana SoR rates."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRates();
  }, [loadRates]);

  const filteredItems = useMemo(() => {
    const items = data?.items ?? [];
    const q = query.trim().toLowerCase();

    return items.filter((item: SoRRecord) => {
      if (partFilter === "part_iii" && !item.part.toLowerCase().includes("part iii")) {
        return false;
      }
      if (partFilter === "part_iv" && !item.part.toLowerCase().includes("part iv")) {
        return false;
      }
      if (partFilter === "composite" && !item.is_composite) {
        return false;
      }
      if (!q) return true;
      return (
        item.item_code.toLowerCase().includes(q) ||
        item.official_description.toLowerCase().includes(q) ||
        item.part.toLowerCase().includes(q) ||
        item.unit.toLowerCase().includes(q)
      );
    });
  }, [data, query, partFilter]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="rounded-2xl border border-[#E2E5DF] bg-white p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-[#143A2E] px-2.5 py-0.5 text-xs font-semibold text-white">
                {data?.edition ?? "Telangana SoR 2026-27"}
              </span>
              <span className="rounded-md bg-amber-100 border border-amber-200 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-900">
                {data?.record_status ?? "synthetic_mvp_benchmark"}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-semibold text-[#143A2E]">
              Telangana Schedule of Rates Reference Browser
            </h1>
            <p className="text-sm text-slate-600 max-w-2xl">
              Deterministic benchmark rates used by GharAudit AI&apos;s Python{" "}
              <code className="font-mono text-xs">Decimal</code> pricing engine.
              GHMC zone adds +40% on eligible labour components and +13.615%
              contractor OH&amp;P on non-composite items.
            </p>
          </div>
          <a
            href={data?.source_url ?? "https://pred.telangana.gov.in/ssr.php"}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#143A2E] bg-[#F7F7F4] px-4 py-2.5 text-xs font-semibold text-[#143A2E] hover:bg-emerald-50 transition-colors min-h-[44px] shrink-0"
          >
            <span>Official Telangana SoR Portal</span>
            <span aria-hidden="true">↗</span>
          </a>
        </div>

        {/* Search & Part Filters */}
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by item code, work description, or unit..."
            className="w-full sm:max-w-md rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] px-4 py-2.5 text-sm text-[#18231F] placeholder:text-slate-400 focus:border-[#143A2E] focus:bg-white focus:outline-none min-h-[44px]"
          />

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {(
              [
                { id: "all", label: `All (${data?.count ?? 0})` },
                { id: "part_iii", label: "Part III (Buildings)" },
                { id: "part_iv", label: "Part IV (Public Health)" },
                { id: "composite", label: "Composite" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPartFilter(tab.id)}
                className={`rounded-full px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors min-h-[40px] ${
                  partFilter === tab.id
                    ? "bg-[#143A2E] text-white"
                    : "bg-[#F7F7F4] text-slate-700 border border-[#E2E5DF] hover:bg-slate-100"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <p className="text-sm">{error}</p>
          <button
            type="button"
            onClick={() => void loadRates()}
            className="rounded-lg bg-rose-700 px-4 py-2 text-xs font-semibold text-white min-h-[44px]"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="space-y-3 animate-pulse">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-24 rounded-xl bg-white border border-[#E2E5DF]"
            />
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E2E5DF] bg-white p-10 text-center">
          <p className="text-sm font-semibold text-slate-800">
            No matching SoR records found
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Try clearing your search query or switching the part filter.
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Cards (< md) */}
          <div className="md:hidden space-y-3">
            {filteredItems.map((item) => (
              <article
                key={item.item_code}
                className="rounded-2xl border border-[#E2E5DF] bg-white p-4 shadow-sm space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs font-semibold text-[#143A2E] bg-[#143A2E]/10 px-2 py-0.5 rounded">
                      {item.item_code}
                    </span>
                    <span className="ml-2 text-[11px] text-slate-500">
                      {item.part}
                    </span>
                  </div>
                  <span className="text-sm font-bold text-[#143A2E] tabular-nums shrink-0">
                    {formatINR(item.base_rate)} / {item.unit}
                  </span>
                </div>

                <p className="text-sm font-medium text-[#18231F]">
                  {item.official_description}
                </p>

                <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#F7F7F4] p-3 text-xs tabular-nums">
                  <div>
                    <span className="text-slate-500 block">Labour</span>
                    <span className="font-semibold text-slate-900">
                      {formatINR(item.labour_component)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Material</span>
                    <span className="font-semibold text-slate-900">
                      {formatINR(item.material_component)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-medium border ${
                      item.locality_allowance_eligible
                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                        : "bg-slate-100 text-slate-600 border-slate-200"
                    }`}
                  >
                    GHMC +40%: {item.locality_allowance_eligible ? "Yes" : "No"}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-medium border ${
                      item.overheads_profit_eligible
                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                        : "bg-slate-100 text-slate-600 border-slate-200"
                    }`}
                  >
                    OH&amp;P +13.615%:{" "}
                    {item.overheads_profit_eligible ? "Yes" : "No"}
                  </span>
                  {item.is_composite && (
                    <span className="rounded-full bg-amber-50 text-amber-900 border border-amber-200 px-2.5 py-0.5 font-medium">
                      Composite
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[#E2E5DF] text-[11px] text-slate-500">
                  <span>{item.source_page}</span>
                  <a
                    href={item.source_url}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-[#143A2E] hover:underline"
                  >
                    Source ↗
                  </a>
                </div>
              </article>
            ))}
          </div>

          {/* Desktop Table (>= md) */}
          <div className="hidden md:block rounded-2xl border border-[#E2E5DF] bg-white shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#E2E5DF] text-left text-sm">
                <thead className="bg-[#F7F7F4] text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Item Code &amp; Part</th>
                    <th className="px-4 py-3">Official Description</th>
                    <th className="px-4 py-3 text-right">Base Rate</th>
                    <th className="px-4 py-3 text-right">Labour / Material</th>
                    <th className="px-4 py-3">Allowances</th>
                    <th className="px-4 py-3 text-right">Provenance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E5DF] bg-white align-top">
                  {filteredItems.map((item) => (
                    <tr
                      key={item.item_code}
                      className="hover:bg-[#F7F7F4]/60 transition-colors"
                    >
                      <td className="px-4 py-4 whitespace-nowrap">
                        <div className="font-mono text-xs font-semibold text-[#143A2E]">
                          {item.item_code}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {item.part}
                        </div>
                        {item.is_composite && (
                          <span className="mt-1 inline-block rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                            Composite Rate
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-4 max-w-md">
                        <p className="font-medium text-[#18231F]">
                          {item.official_description}
                        </p>
                        <p className="text-xs text-slate-500 mt-1">
                          Canonical Unit:{" "}
                          <strong className="font-mono text-slate-700">
                            {item.unit}
                          </strong>
                        </p>
                      </td>
                      <td className="px-4 py-4 text-right whitespace-nowrap font-semibold text-[#143A2E] tabular-nums">
                        {formatINR(item.base_rate)}
                        <div className="text-[11px] font-normal text-slate-500">
                          per {item.unit}
                        </div>
                      </td>
                      <td className="px-4 py-4 text-right whitespace-nowrap text-xs tabular-nums">
                        <div>
                          <span className="text-slate-500">Lab: </span>
                          <span className="font-medium text-slate-900">
                            {formatINR(item.labour_component)}
                          </span>
                        </div>
                        <div className="mt-0.5">
                          <span className="text-slate-500">Mat: </span>
                          <span className="font-medium text-slate-900">
                            {formatINR(item.material_component)}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-4 text-xs">
                        <div className="flex flex-col gap-1">
                          <span
                            className={
                              item.locality_allowance_eligible
                                ? "text-emerald-800 font-medium"
                                : "text-slate-400"
                            }
                          >
                            GHMC +40% Labour:{" "}
                            {item.locality_allowance_eligible ? "Eligible" : "No"}
                          </span>
                          <span
                            className={
                              item.overheads_profit_eligible
                                ? "text-emerald-800 font-medium"
                                : "text-slate-400"
                            }
                          >
                            OH&amp;P +13.615%:{" "}
                            {item.overheads_profit_eligible ? "Eligible" : "No"}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-4 text-right whitespace-nowrap text-xs">
                        <div className="text-slate-700 font-medium">
                          {item.source_page}
                        </div>
                        <div className="mt-1">
                          <a
                            href={item.source_url}
                            target="_blank"
                            rel="noreferrer"
                            className="font-semibold text-[#143A2E] hover:underline"
                          >
                            pred.telangana.gov.in ↗
                          </a>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
