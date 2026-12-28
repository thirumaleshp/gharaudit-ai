"use client";

import { useRef, useState } from "react";
import { SeverityPill } from "@/components/StatusPill";
import type { AuditDetail } from "@/types/audit";

type ViewMode = "slider" | "side_by_side" | "toggle";

export default function VisualComparisonTab({ audit }: { audit: AuditDetail }) {
  const [sliderPos, setSliderPos] = useState(50);
  const [viewMode, setViewMode] = useState<ViewMode>("slider");
  const [toggleShowCurrent, setToggleShowCurrent] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const baselineUrl =
    audit.media?.baseline_wall_url || "/api/media/demo/hyd001_baseline_wall.png";
  const currentUrl =
    audit.media?.current_wall_url || "/api/media/demo/hyd001_current_wall.png";

  const updateFromClientX = (clientX: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSliderPos(Math.max(0, Math.min(100, Math.round(pct))));
  };

  const findings = audit.inspection_findings ?? [];

  return (
    <div className="space-y-6">
      {/* Visual Comparison Card */}
      <section className="rounded-2xl border border-[#E2E5DF] bg-white p-4 sm:p-6 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#143A2E]">
              Before and after inspection
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Drag the divider to compare the move-in baseline photo with the
              current site photo.
            </p>
          </div>

          {/* Mode Switcher */}
          <div className="inline-flex rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] p-1 self-start">
            {(
              [
                { id: "slider", label: "Slider" },
                { id: "side_by_side", label: "Side by side" },
                { id: "toggle", label: "Toggle" },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setViewMode(mode.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors min-h-[38px] ${
                  viewMode === mode.id
                    ? "bg-[#143A2E] text-white"
                    : "text-slate-700 hover:text-[#143A2E]"
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>

        {/* Mode 1: Interactive Pointer + Touch Drag Slider */}
        {viewMode === "slider" && (
          <div className="space-y-3">
            <div
              ref={containerRef}
              onPointerDown={(e) => {
                setIsDragging(true);
                e.currentTarget.setPointerCapture(e.pointerId);
                updateFromClientX(e.clientX);
              }}
              onPointerMove={(e) => {
                if (!isDragging) return;
                updateFromClientX(e.clientX);
              }}
              onPointerUp={() => setIsDragging(false)}
              onPointerCancel={() => setIsDragging(false)}
              className="relative w-full aspect-[4/3] sm:aspect-[16/10] max-h-[460px] overflow-hidden rounded-xl border border-[#E2E5DF] bg-slate-900 select-none touch-none cursor-ew-resize"
            >
              {/* Current (After) Base Layer */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={currentUrl}
                alt="Current site condition"
                draggable={false}
                className="absolute inset-0 h-full w-full object-cover pointer-events-none"
              />

              {/* Baseline (Before) Clipped Layer */}
              <div
                className="absolute inset-0 overflow-hidden pointer-events-none"
                style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={baselineUrl}
                  alt="Baseline move-in condition"
                  draggable={false}
                  className="h-full w-full object-cover"
                />
              </div>

              {/* Corner Labels */}
              <span className="absolute top-3 left-3 rounded-lg bg-[#143A2E]/90 px-2.5 py-1 text-xs font-medium text-white">
                Baseline (before)
              </span>
              <span className="absolute top-3 right-3 rounded-lg bg-slate-900/85 px-2.5 py-1 text-xs font-medium text-white">
                Current (after)
              </span>

              {/* Vertical Divider & Thumb Handle */}
              <div
                className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.6)] pointer-events-none"
                style={{ left: `${sliderPos}%` }}
              >
                <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#143A2E] shadow-md border-2 border-[#143A2E]">
                  <svg
                    className="h-4 w-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M8 7l-5 5 5 5" />
                    <path d="M16 7l5 5-5 5" />
                  </svg>
                </div>
              </div>
            </div>

            {/* Accessible Range Control */}
            <div className="flex items-center gap-3 px-1">
              <span className="text-xs font-medium text-slate-600">Before</span>
              <input
                type="range"
                min={0}
                max={100}
                value={sliderPos}
                onChange={(e) => setSliderPos(Number(e.target.value))}
                aria-label="Before and after comparison position"
                className="flex-1 accent-[#143A2E] h-2 cursor-pointer"
              />
              <span className="text-xs font-medium text-slate-600">After</span>
            </div>
          </div>
        )}

        {/* Mode 2: Side-by-Side */}
        {viewMode === "side_by_side" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <figure className="rounded-xl overflow-hidden border border-[#E2E5DF] bg-[#F7F7F4]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={baselineUrl}
                alt="Baseline move-in condition"
                className="w-full h-56 sm:h-72 object-cover"
              />
              <figcaption className="px-3.5 py-2 text-xs font-medium text-[#143A2E]">
                Baseline (move-in condition)
              </figcaption>
            </figure>
            <figure className="rounded-xl overflow-hidden border border-[#E2E5DF] bg-[#F7F7F4]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={currentUrl}
                alt="Current site condition"
                className="w-full h-56 sm:h-72 object-cover"
              />
              <figcaption className="px-3.5 py-2 text-xs font-medium text-slate-800">
                Current inspection photo
              </figcaption>
            </figure>
          </div>
        )}

        {/* Mode 3: Single Tap Toggle */}
        {viewMode === "toggle" && (
          <div className="space-y-3">
            <div className="relative overflow-hidden rounded-xl border border-[#E2E5DF] bg-slate-900">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={toggleShowCurrent ? currentUrl : baselineUrl}
                alt={toggleShowCurrent ? "Current photo" : "Baseline photo"}
                className="w-full max-h-[420px] object-cover"
              />
              <span className="absolute top-3 left-3 rounded-lg bg-[#143A2E]/90 px-2.5 py-1 text-xs font-medium text-white">
                {toggleShowCurrent ? "Current (after)" : "Baseline (before)"}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setToggleShowCurrent((prev) => !prev)}
              className="w-full rounded-xl bg-[#143A2E] py-3 text-sm font-semibold text-white hover:bg-[#0F2D24] min-h-[44px]"
            >
              {toggleShowCurrent ? "Show baseline photo" : "Show current photo"}
            </button>
          </div>
        )}
      </section>

      {/* Structured Defect Findings Cards */}
      <section className="space-y-3">
        <div>
          <h3 className="text-base font-semibold text-[#143A2E] tabular-nums">
            Visual findings ({findings.length})
          </h3>
          <p className="text-xs text-slate-500">
            Based on visible photo evidence. Concealed damage is marked
            uncertain until verified on site.
          </p>
        </div>

        {findings.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#E2E5DF] bg-white p-6 text-center text-sm text-slate-600">
            No visual findings were attached to this audit.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {findings.map((finding, idx) => (
              <article
                key={finding.finding_id ?? finding.defect_id ?? idx}
                className="rounded-2xl border border-[#E2E5DF] bg-white p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      <span className="font-mono font-semibold text-[#143A2E]">
                        {finding.finding_id ??
                          finding.defect_id ??
                          `DEF-0${idx + 1}`}
                      </span>
                      <span>·</span>
                      <span>{finding.room}</span>
                    </div>
                    <h4 className="text-sm font-semibold text-[#18231F] capitalize">
                      {finding.defect_type.replaceAll("_", " ")}
                    </h4>
                  </div>
                  <SeverityPill severity={String(finding.severity)} />
                </div>

                <p className="text-xs leading-relaxed text-slate-700">
                  {finding.visible_change || finding.description}
                </p>

                {finding.uncertainty_note && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950">
                    <span className="font-semibold">Uncertainty: </span>
                    {finding.uncertainty_note}
                  </div>
                )}

                {(finding.recommended_next_inspection ||
                  finding.recommended_repair_scope) && (
                  <div className="rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] p-3 text-xs text-slate-700">
                    <span className="font-semibold text-[#143A2E]">
                      Next inspection step:{" "}
                    </span>
                    {finding.recommended_next_inspection ||
                      finding.recommended_repair_scope}
                  </div>
                )}

                {finding.evidence_reference && (
                  <p className="text-xs font-mono text-slate-500 pt-1 border-t border-[#E2E5DF]">
                    Evidence: {finding.evidence_reference}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
