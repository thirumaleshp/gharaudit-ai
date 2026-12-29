"use client";

import { useMemo, useRef, useState } from "react";
import { SeverityPill } from "@/components/StatusPill";
import type { AuditDetail, InspectionFinding } from "@/types/audit";

type ViewMode = "slider" | "side_by_side" | "toggle";

interface PinPosition {
  x: number;
  y: number;
}

const FALLBACK_PIN_POSITIONS: PinPosition[] = [
  { x: 26, y: 68 },
  { x: 36, y: 46 },
  { x: 72, y: 30 },
  { x: 66, y: 60 },
  { x: 52, y: 74 },
  { x: 28, y: 28 },
];

function computePinPositions(findings: InspectionFinding[]): PinPosition[] {
  const used: PinPosition[] = [];

  return findings.map((finding, idx) => {
    const label = `${finding.defect_type ?? ""} ${finding.surface ?? ""} ${finding.visible_change ?? ""}`.toLowerCase();

    let base: PinPosition;
    if (
      label.includes("damp") ||
      label.includes("seepage") ||
      label.includes("water") ||
      label.includes("moisture") ||
      label.includes("leak")
    ) {
      base = { x: 24, y: 68 };
    } else if (
      label.includes("peel") ||
      label.includes("paint") ||
      label.includes("flak") ||
      label.includes("blister") ||
      label.includes("efflorescence")
    ) {
      base = { x: 35, y: 47 };
    } else if (
      label.includes("crack") ||
      label.includes("hairline") ||
      label.includes("plaster") ||
      label.includes("structural")
    ) {
      base = { x: 72, y: 28 };
    } else if (
      label.includes("mold") ||
      label.includes("mould") ||
      label.includes("fung") ||
      label.includes("stain")
    ) {
      base = { x: 66, y: 58 };
    } else if (
      label.includes("tile") ||
      label.includes("grout") ||
      label.includes("floor")
    ) {
      base = { x: 70, y: 76 };
    } else if (
      label.includes("blur") ||
      label.includes("fixture") ||
      label.includes("electrical") ||
      label.includes("unable")
    ) {
      base = { x: 28, y: 28 };
    } else {
      base = FALLBACK_PIN_POSITIONS[idx % FALLBACK_PIN_POSITIONS.length];
    }

    // Nudge slightly if another pin already occupies a nearby coordinate
    let candidate = { ...base };
    let attempts = 0;
    while (
      attempts < 6 &&
      used.some(
        (p) => Math.abs(p.x - candidate.x) < 10 && Math.abs(p.y - candidate.y) < 10
      )
    ) {
      attempts += 1;
      candidate = {
        x: Math.min(86, Math.max(14, base.x + attempts * 11 * (attempts % 2 === 0 ? -1 : 1))),
        y: Math.min(84, Math.max(18, base.y + (attempts % 2 === 0 ? -8 : 8))),
      };
    }

    used.push(candidate);
    return candidate;
  });
}

function getFindingKey(finding: InspectionFinding, idx: number): string {
  return String(finding.finding_id ?? finding.defect_id ?? `DEF-0${idx + 1}`);
}

export default function VisualComparisonTab({ audit }: { audit: AuditDetail }) {
  const baselineUrl =
    audit.media?.baseline_wall_url || "/api/media/demo/hyd001_baseline_wall.png";
  const currentUrl =
    audit.media?.current_wall_url || "/api/media/demo/hyd001_current_wall.png";
  const hasBothImages = Boolean(baselineUrl && currentUrl);

  const [sliderPos, setSliderPos] = useState(48);
  const [viewMode, setViewMode] = useState<ViewMode>(
    hasBothImages ? "slider" : "side_by_side"
  );
  const [toggleShowCurrent, setToggleShowCurrent] = useState(true);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const cardRefs = useRef<Record<string, HTMLElement | null>>({});

  const findings = useMemo(
    () => audit.inspection_findings ?? [],
    [audit.inspection_findings]
  );

  const pinPositions = useMemo(() => computePinPositions(findings), [findings]);

  const hasQualityWarning = useMemo(
    () =>
      findings.some(
        (f) =>
          String(f.severity).toLowerCase() === "unable_to_assess" ||
          String(f.severity).toLowerCase() === "unknown" ||
          f.defect_type === "unable_to_assess" ||
          f.image_quality_ok === false ||
          (f as unknown as { evidence_quality?: string }).evidence_quality ===
            "low"
      ),
    [findings]
  );

  const selectedFindingIndex = useMemo(() => {
    if (!selectedKey) return -1;
    return findings.findIndex((f, idx) => getFindingKey(f, idx) === selectedKey);
  }, [findings, selectedKey]);

  const selectedFinding =
    selectedFindingIndex >= 0 ? findings[selectedFindingIndex] : null;

  const handleSelectPin = (key: string, idx: number, shouldScroll: boolean) => {
    setSelectedKey(key);
    const pin = pinPositions[idx];
    if (viewMode === "slider" && pin && sliderPos > pin.x - 10) {
      setSliderPos(Math.max(0, Math.round(pin.x - 16)));
    }
    if (viewMode === "toggle" && !toggleShowCurrent) {
      setToggleShowCurrent(true);
    }
    if (shouldScroll) {
      const cardEl = cardRefs.current[key];
      if (cardEl) {
        cardEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }
  };

  const renderDefectPins = (hideCoveredByBaseline: boolean) =>
    findings.map((finding, idx) => {
      const key = getFindingKey(finding, idx);
      const pos = pinPositions[idx];
      if (!pos) return null;

      const isSelected = selectedKey === key;
      const isCovered = hideCoveredByBaseline && sliderPos > pos.x + 2;
      const severity = String(finding.severity).toLowerCase();
      const isUnableToAssess =
        severity === "unable_to_assess" || finding.image_quality_ok === false;

      const badgeColor = isSelected
        ? "bg-[#143A2E] text-white ring-2 ring-[#143A2E] ring-offset-2 scale-110"
        : isUnableToAssess
        ? "bg-amber-600 text-white border-2 border-white hover:bg-amber-700"
        : severity === "high" || severity === "critical"
        ? "bg-rose-700 text-white border-2 border-white hover:bg-rose-800"
        : "bg-[#143A2E] text-white border-2 border-white hover:bg-[#0F2D24]";

      return (
        <button
          key={key}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleSelectPin(key, idx, true);
          }}
          aria-label={`Inspect finding ${idx + 1}: ${finding.defect_type.replaceAll("_", " ")} in ${finding.room}`}
          aria-pressed={isSelected}
          style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
          className={`absolute z-20 -translate-x-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-white transition-opacity ${
            isCovered && !isSelected ? "opacity-45 hover:opacity-100" : "opacity-100"
          }`}
        >
          <span
            className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold shadow-md transition-transform ${badgeColor}`}
          >
            {idx + 1}
          </span>
        </button>
      );
    });

  return (
    <div className="space-y-6">
      {/* Blurry / Unable-to-Assess Honesty Banner */}
      {hasQualityWarning && (
        <div
          role="status"
          className="rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3.5 text-xs text-amber-950 flex flex-col gap-1"
        >
          <p className="font-semibold">
            Photo clarity note: one or more findings are marked unable to assess
          </p>
          <p className="leading-relaxed text-amber-900">
            Blurry or low-light photos cannot confirm concealed or fixture-level
            damage. Request a well-lit, in-focus photo before approving repair
            costs for flagged items.
          </p>
        </div>
      )}

      {/* Visual Comparison Card */}
      <section className="rounded-2xl border border-[#E2E5DF] bg-white p-4 sm:p-6 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#143A2E]">
              Before and after inspection
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Drag the divider to compare baseline and current photos. Tap a
              numbered pin to inspect the matching finding below.
            </p>
          </div>

          {/* Mode Switcher */}
          <div className="inline-flex rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] p-1 self-start">
            {(
              [
                { id: "slider", label: "Before / After" },
                { id: "side_by_side", label: "Side by side" },
                { id: "toggle", label: "Toggle" },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                disabled={mode.id === "slider" && !hasBothImages}
                onClick={() => setViewMode(mode.id)}
                className={`rounded-lg px-3 py-2 text-xs font-medium transition-colors min-h-[44px] disabled:opacity-40 ${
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

        {/* Mode 1: Interactive Split Slider with Native Range Overlay + Clickable Pins */}
        {viewMode === "slider" && hasBothImages && (
          <div className="space-y-3">
            <div className="relative w-full aspect-[4/3] sm:aspect-[16/10] max-h-[460px] overflow-hidden rounded-xl border border-[#E2E5DF] bg-slate-900 touch-none select-none">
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
              <span className="pointer-events-none absolute top-3 left-3 z-10 rounded-lg bg-[#143A2E]/90 px-2.5 py-1 text-xs font-medium text-white shadow-sm">
                Baseline
              </span>
              <span className="pointer-events-none absolute top-3 right-3 z-10 rounded-lg bg-slate-900/85 px-2.5 py-1 text-xs font-medium text-white shadow-sm">
                Current
              </span>

              {/* Vertical Divider & Crisp Handle */}
              <div
                className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.65)]"
                style={{ left: `${sliderPos}%` }}
              >
                <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#143A2E] shadow-md border-2 border-[#143A2E]">
                  <svg
                    className="h-4 w-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M8 7l-5 5 5 5" />
                    <path d="M16 7l5 5-5 5" />
                  </svg>
                </div>
              </div>

              {/* Zero-dependency Mouse + Touch Range Overlay */}
              <input
                type="range"
                min={0}
                max={100}
                value={sliderPos}
                onChange={(e) => setSliderPos(Number(e.target.value))}
                aria-label="Drag to compare baseline and current inspection photos"
                className="absolute inset-0 z-10 h-full w-full cursor-ew-resize opacity-0 m-0 touch-none select-none"
              />

              {/* Clickable Numbered Defect Pins on Current Image */}
              {renderDefectPins(true)}
            </div>

            {/* Selected Pin Summary Strip */}
            {selectedFinding && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#143A2E]/25 bg-[#F7F7F4] px-3.5 py-2.5 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#143A2E] text-[11px] font-bold text-white">
                    {selectedFindingIndex + 1}
                  </span>
                  <span className="font-semibold text-[#18231F] capitalize truncate">
                    {selectedFinding.defect_type.replaceAll("_", " ")}
                  </span>
                  <span className="text-slate-500">·</span>
                  <span className="text-slate-600 truncate">
                    {selectedFinding.room}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedKey(null)}
                  className="min-h-[44px] inline-flex items-center px-3 text-xs font-medium text-[#143A2E] hover:underline"
                >
                  Clear selection
                </button>
              </div>
            )}

            {/* Accessible Fine-Tuning Range Control */}
            <div className="flex items-center gap-3 px-1">
              <span className="text-xs font-medium text-slate-600">
                Baseline
              </span>
              <input
                type="range"
                min={0}
                max={100}
                value={sliderPos}
                onChange={(e) => setSliderPos(Number(e.target.value))}
                aria-label="Before and after comparison position"
                className="flex-1 accent-[#143A2E] h-2 cursor-pointer"
              />
              <span className="text-xs font-medium text-slate-600">
                Current
              </span>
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
              <div className="relative h-56 sm:h-72">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={currentUrl}
                  alt="Current site condition"
                  className="w-full h-full object-cover"
                />
                {renderDefectPins(false)}
              </div>
              <figcaption className="px-3.5 py-2 text-xs font-medium text-slate-800">
                Current inspection photo (tap numbered pins)
              </figcaption>
            </figure>
          </div>
        )}

        {/* Mode 3: Single Tap Toggle */}
        {viewMode === "toggle" && (
          <div className="space-y-3">
            <div className="relative overflow-hidden rounded-xl border border-[#E2E5DF] bg-slate-900 aspect-[4/3] sm:aspect-[16/10] max-h-[420px]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={toggleShowCurrent ? currentUrl : baselineUrl}
                alt={toggleShowCurrent ? "Current photo" : "Baseline photo"}
                className="w-full h-full object-cover"
              />
              <span className="absolute top-3 left-3 z-10 rounded-lg bg-[#143A2E]/90 px-2.5 py-1 text-xs font-medium text-white">
                {toggleShowCurrent ? "Current" : "Baseline"}
              </span>
              {toggleShowCurrent && renderDefectPins(false)}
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
          <p className="text-xs text-slate-600">
            Tap any finding card to highlight its pin on the photo. Concealed
            damage is marked uncertain until verified on site.
          </p>
        </div>

        {findings.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#E2E5DF] bg-white p-6 text-center text-sm text-slate-600">
            No visual findings were attached to this audit.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {findings.map((finding, idx) => {
              const key = getFindingKey(finding, idx);
              const isSelected = selectedKey === key;

              return (
                <article
                  key={key}
                  ref={(el) => {
                    cardRefs.current[key] = el;
                  }}
                  onClick={() => handleSelectPin(key, idx, false)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleSelectPin(key, idx, false);
                    }
                  }}
                  className={`rounded-2xl border p-5 space-y-3 text-left transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#143A2E] ${
                    isSelected
                      ? "border-[#143A2E] bg-[#F7F7F4]/60 ring-2 ring-[#143A2E]"
                      : "border-[#E2E5DF] bg-white hover:border-[#143A2E]/40"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-3">
                      <span
                        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                          isSelected
                            ? "bg-[#143A2E] text-white"
                            : "bg-[#F7F7F4] text-[#143A2E] border border-[#E2E5DF]"
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                          <span className="font-mono font-semibold text-[#143A2E]">
                            {key}
                          </span>
                          <span>·</span>
                          <span>{finding.room}</span>
                        </div>
                        <h4 className="text-sm font-semibold text-[#18231F] capitalize">
                          {finding.defect_type.replaceAll("_", " ")}
                        </h4>
                      </div>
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
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
