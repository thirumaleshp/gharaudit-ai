"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState, type FormEvent } from "react";
import { SeverityPill } from "@/components/StatusPill";
import {
  compareInspectionImages,
  createProperty,
  extractQuotationFile,
  getProperties,
  runDeterministicAudit,
} from "@/lib/api";
import { formatINR } from "@/lib/format";
import type {
  CompareResponse,
  EditableQuotationLine,
  ExtractedQuotation,
  PropertySummary,
} from "@/types/audit";

const STEPS = [
  { num: 1, title: "Property & baseline" },
  { num: 2, title: "Current evidence" },
  { num: 3, title: "Quotation & audit" },
];

const ROOM_PRESETS = [
  "Bedroom",
  "Master Bedroom",
  "Bathroom",
  "Living Room",
  "Kitchen",
  "Balcony",
] as const;

interface LoggedIssue {
  id: string;
  room: string;
  photoPreview: string;
  photoLabel: string;
  currentImageUrl?: string | null;
  compareResult: CompareResponse;
}

function NewAuditWizardInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialPropId = searchParams.get("propertyId") || "HYD-001";

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [properties, setProperties] = useState<PropertySummary[]>([]);
  const [propertyId, setPropertyId] = useState(initialPropId);
  const [room, setRoom] = useState("Bedroom");
  const [customRooms, setCustomRooms] = useState<string[]>([]);
  const [newRoomInput, setNewRoomInput] = useState("");
  const [showAddRoom, setShowAddRoom] = useState(false);

  // Quick inline Add Property form
  const [showAddProperty, setShowAddProperty] = useState(false);
  const [newPropName, setNewPropName] = useState("");
  const [newPropCity, setNewPropCity] = useState("Hyderabad");
  const [newPropZone, setNewPropZone] = useState<"GHMC" | "Non-GHMC">("GHMC");
  const [newPropRooms, setNewPropRooms] = useState(
    "Bedroom, Living Room, Bathroom, Kitchen"
  );
  const [creatingProp, setCreatingProp] = useState(false);
  const [propFormError, setPropFormError] = useState<string | null>(null);

  // Step 1: Baseline evidence
  const [baselineFile, setBaselineFile] = useState<File | null>(null);
  const [baselinePreset, setBaselinePreset] = useState<string | null>(
    "hyd001_baseline_wall"
  );
  const [baselinePreview, setBaselinePreview] = useState<string>(
    "/api/media/demo/hyd001_baseline_wall.png"
  );

  // Step 2: Current evidence & visual compare (supports multiple issues)
  const [currentFile, setCurrentFile] = useState<File | null>(null);
  const [currentPreset, setCurrentPreset] = useState<string | null>(null);
  const [currentPreview, setCurrentPreview] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);
  const [compareResult, setCompareResult] = useState<CompareResponse | null>(
    null
  );
  const [compareError, setCompareError] = useState<string | null>(null);
  const [loggedIssues, setLoggedIssues] = useState<LoggedIssue[]>([]);
  const [activeIssueId, setActiveIssueId] = useState<string | null>(null);

  // Step 3: Quotation upload & extract
  const [quoteFile, setQuoteFile] = useState<File | null>(null);
  const [quotePreset, setQuotePreset] = useState<string | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [quotation, setQuotation] = useState<ExtractedQuotation | null>(null);
  const [arithmeticPreview, setArithmeticPreview] = useState<{
    is_valid: boolean;
    discrepancies: string[];
  } | null>(null);

  // Final run
  const [runningAudit, setRunningAudit] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);

  useEffect(() => {
    getProperties()
      .then((res) => {
        setProperties(res.items ?? []);
        if (
          res.items?.length &&
          !res.items.some((p) => p.property_id === initialPropId)
        ) {
          setPropertyId(res.items[0].property_id);
        }
      })
      .catch(() => undefined);
  }, [initialPropId]);

  const selectedProperty = properties.find((p) => p.property_id === propertyId);

  const availableRooms = Array.from(
    new Set([
      ...(selectedProperty?.rooms ?? []),
      ...ROOM_PRESETS,
      ...customRooms,
      ...(room ? [room] : []),
    ])
  );

  const handleAddCustomRoom = () => {
    const trimmed = newRoomInput.trim();
    if (!trimmed) return;
    setCustomRooms((prev) => (prev.includes(trimmed) ? prev : [...prev, trimmed]));
    setRoom(trimmed);
    setNewRoomInput("");
    setShowAddRoom(false);
  };

  const handleQuickCreateProperty = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = newPropName.trim();
    if (!trimmedName) {
      setPropFormError("Please enter a property name.");
      return;
    }
    setCreatingProp(true);
    setPropFormError(null);
    try {
      const parsedRooms = newPropRooms
        .split(",")
        .map((r) => r.trim())
        .filter(Boolean);
      const created = await createProperty({
        name: trimmedName,
        city: newPropCity.trim() || "Hyderabad",
        zone: newPropZone,
        rooms: parsedRooms.length > 0 ? parsedRooms : ["Bedroom", "Bathroom"],
      });
      setProperties((prev) => [created, ...prev]);
      setPropertyId(created.property_id);
      if (created.rooms?.length) {
        setRoom(created.rooms[0]);
      }
      setNewPropName("");
      setShowAddProperty(false);
    } catch (err) {
      setPropFormError(
        err instanceof Error ? err.message : "Could not create property."
      );
    } finally {
      setCreatingProp(false);
    }
  };

  const handleBaselineUpload = (file: File | null) => {
    if (!file) return;
    setBaselineFile(file);
    setBaselinePreset(null);
    setBaselinePreview(URL.createObjectURL(file));
  };

  const useSyntheticBaseline = () => {
    setBaselineFile(null);
    setBaselinePreset("hyd001_baseline_wall");
    setBaselinePreview("/api/media/demo/hyd001_baseline_wall.png");
  };

  const runVisualCompare = useCallback(
    async (opts: {
      file?: File | null;
      preset?: string | null;
      previewUrl: string;
      photoLabel: string;
      issueId: string;
    }) => {
      setComparing(true);
      setCompareError(null);
      setCompareResult(null);
      try {
        const fd = new FormData();
        fd.append("property_id", propertyId);
        fd.append("room", room);

        if (baselineFile) {
          fd.append("baseline_file", baselineFile);
        } else if (baselinePreset) {
          fd.append("baseline_preset", baselinePreset);
        }

        if (opts.file) {
          fd.append("current_file", opts.file);
        } else if (opts.preset) {
          fd.append("current_preset", opts.preset);
        }

        const res = await compareInspectionImages(fd);
        setCompareResult(res);
        setLoggedIssues((prev) => {
          const entry: LoggedIssue = {
            id: opts.issueId,
            room,
            photoPreview: opts.previewUrl,
            photoLabel: opts.photoLabel,
            currentImageUrl: res.current_image_url,
            compareResult: res,
          };
          const exists = prev.some((item) => item.id === opts.issueId);
          return exists
            ? prev.map((item) => (item.id === opts.issueId ? entry : item))
            : [...prev, entry];
        });
      } catch (err) {
        setCompareError(
          err instanceof Error
            ? err.message
            : "Visual comparison failed. Please retry."
        );
      } finally {
        setComparing(false);
      }
    },
    [propertyId, room, baselineFile, baselinePreset]
  );

  const handleCurrentUpload = (file: File | null) => {
    if (!file) return;
    const previewUrl = URL.createObjectURL(file);
    const issueId = activeIssueId ?? `issue-${Date.now()}`;
    setActiveIssueId(issueId);
    setCurrentFile(file);
    setCurrentPreset(null);
    setCurrentPreview(previewUrl);
    void runVisualCompare({
      file,
      preset: null,
      previewUrl,
      photoLabel: file.name || "Camera photo",
      issueId,
    });
  };

  const handleCurrentPreset = (
    preset: "hyd001_current_wall" | "hyd001_blurry_fixture"
  ) => {
    const previewUrl =
      preset === "hyd001_current_wall"
        ? "/api/media/demo/hyd001_current_wall.png"
        : "/api/media/demo/hyd001_blurry_fixture.png";
    const issueId = activeIssueId ?? `issue-${Date.now()}`;
    setActiveIssueId(issueId);
    setCurrentFile(null);
    setCurrentPreset(preset);
    setCurrentPreview(previewUrl);
    void runVisualCompare({
      file: null,
      preset,
      previewUrl,
      photoLabel: preset,
      issueId,
    });
  };

  const handleStartAnotherIssue = () => {
    setActiveIssueId(`issue-${Date.now()}`);
    setCurrentFile(null);
    setCurrentPreset(null);
    setCurrentPreview(null);
    setCompareResult(null);
    setCompareError(null);
  };

  const handleRemoveLoggedIssue = (issueId: string) => {
    setLoggedIssues((prev) => prev.filter((item) => item.id !== issueId));
    if (activeIssueId === issueId) {
      handleStartAnotherIssue();
    }
  };

  const runQuotationExtraction = useCallback(
    async (opts: { file?: File | null; preset?: string | null }) => {
      setExtracting(true);
      setExtractError(null);
      try {
        const fd = new FormData();
        fd.append("property_id", propertyId);
        if (opts.file) {
          fd.append("file", opts.file);
        } else if (opts.preset) {
          fd.append("quotation_preset", opts.preset);
        }

        const res = await extractQuotationFile(fd);
        const extracted =
          res.quotation ??
          (res as unknown as { extracted_quotation?: ExtractedQuotation })
            .extracted_quotation ??
          null;
        setQuotation(extracted);
        setArithmeticPreview(res.arithmetic_preview ?? null);
      } catch (err) {
        setExtractError(
          err instanceof Error
            ? err.message
            : "Quotation extraction failed. Please retry."
        );
      } finally {
        setExtracting(false);
      }
    },
    [propertyId]
  );

  const handleQuoteUpload = (file: File | null) => {
    if (!file) return;
    setQuoteFile(file);
    setQuotePreset(null);
    void runQuotationExtraction({ file, preset: null });
  };

  const handleQuotePreset = (
    preset: "hyd001_contractor_quote_30000" | "hyd001_bad_math_quote"
  ) => {
    setQuoteFile(null);
    setQuotePreset(preset);
    void runQuotationExtraction({ file: null, preset });
  };

  const updateLine = (
    idx: number,
    field: keyof EditableQuotationLine,
    value: string
  ) => {
    if (!quotation) return;
    const nextLines = quotation.lines.map((line, i) => {
      if (i !== idx) return line;
      const updated = {
        ...line,
        [field]: field === "matched_sor_code" ? value || null : value,
      };
      if (field === "quantity" || field === "unit_rate") {
        const q = Number(updated.quantity);
        const r = Number(updated.unit_rate);
        if (!Number.isNaN(q) && !Number.isNaN(r)) {
          updated.quoted_line_total = (q * r).toFixed(2);
        }
      }
      return updated;
    });
    const subtotal = nextLines
      .reduce((acc, l) => acc + (Number(l.quoted_line_total) || 0), 0)
      .toFixed(2);
    setQuotation({
      ...quotation,
      lines: nextLines,
      quoted_subtotal: subtotal,
      quoted_grand_total: subtotal,
    });
  };

  const handleRunAudit = async () => {
    if (!quotation) return;
    setRunningAudit(true);
    setRunError(null);
    try {
      const combinedFindings =
        loggedIssues.length > 0
          ? loggedIssues.flatMap((issue, issueIdx) =>
              (issue.compareResult.findings ?? []).map((f, fIdx) => ({
                ...f,
                finding_id:
                  f.finding_id || `ISS${issueIdx + 1}-F${fIdx + 1}`,
                room: f.room || issue.room,
              }))
            )
          : compareResult?.findings ?? [];

      const latestIssue = loggedIssues[loggedIssues.length - 1];
      const baselineUrl =
        compareResult?.baseline_image_url ??
        latestIssue?.compareResult.baseline_image_url ??
        (baselinePreset
          ? `/api/media/demo/${baselinePreset}.png`
          : undefined);
      const currentUrl =
        compareResult?.current_image_url ??
        latestIssue?.currentImageUrl ??
        (currentPreset ? `/api/media/demo/${currentPreset}.png` : undefined);

      const payload = {
        property_id: propertyId,
        room,
        zone: selectedProperty?.zone ?? "GHMC",
        baseline_image_url: baselineUrl,
        current_image_url: currentUrl,
        ...(baselineUrl || currentUrl
          ? {
              media: {
                ...(baselineUrl ? { baseline_wall_url: baselineUrl } : {}),
                ...(currentUrl ? { current_wall_url: currentUrl } : {}),
              },
            }
          : {}),
        inspection_findings: combinedFindings,
        quotation,
      };
      const result = await runDeterministicAudit(payload);
      router.push(`/audits/${encodeURIComponent(result.audit_id)}`);
    } catch (err) {
      setRunError(
        err instanceof Error ? err.message : "Failed to run deterministic audit."
      );
      setRunningAudit(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Header + 3-Step Mobile Stepper */}
      <section className="rounded-2xl border border-[#E2E5DF] bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold text-[#143A2E]">
              Start a new audit
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Upload inspection photos and a contractor quotation, or load the
              HYD-001 synthetic test fixtures.
            </p>
          </div>
          <Link
            href={`/live?propertyId=${encodeURIComponent(propertyId)}`}
            className="inline-flex items-center justify-center rounded-xl border border-[#143A2E] bg-white px-3.5 py-2 text-xs font-semibold text-[#143A2E] hover:bg-emerald-50 transition-colors min-h-[44px] shrink-0"
          >
            Use live camera walkthrough
          </Link>
        </div>

        <ol className="mt-5 grid grid-cols-3 gap-2">
          {STEPS.map((s) => {
            const active = step === s.num;
            const completed = step > s.num;
            return (
              <li key={s.num}>
                <button
                  type="button"
                  onClick={() => setStep(s.num as 1 | 2 | 3)}
                  className={`w-full rounded-xl border p-2.5 sm:p-3 text-left transition-colors min-h-[56px] ${
                    active
                      ? "border-[#143A2E] bg-[#143A2E] text-white"
                      : completed
                      ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                      : "border-[#E2E5DF] bg-[#F7F7F4] text-slate-700"
                  }`}
                >
                  <div className="text-xs opacity-80 tabular-nums">
                    Step {s.num}
                  </div>
                  <div className="text-xs sm:text-sm font-semibold truncate mt-0.5">
                    {s.title}
                  </div>
                </button>
              </li>
            );
          })}
        </ol>
      </section>

      {/* STEP 1: Property & Baseline Evidence */}
      {step === 1 && (
        <section className="rounded-2xl border border-[#E2E5DF] bg-white p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-[#143A2E]">
              Property and baseline photo
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Choose the property, inspected room, and reference baseline photo.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="wizard-property"
                  className="block text-xs font-medium text-slate-600"
                >
                  Property
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setPropFormError(null);
                    setShowAddProperty((v) => !v);
                  }}
                  className="inline-flex items-center min-h-[44px] px-2 text-xs font-semibold text-[#143A2E] hover:underline"
                >
                  {showAddProperty ? "Cancel" : "+ Add property"}
                </button>
              </div>
              <select
                id="wizard-property"
                value={propertyId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setPropertyId(nextId);
                  const found = properties.find((p) => p.property_id === nextId);
                  if (found?.rooms?.length) {
                    setRoom(found.rooms[0]);
                  }
                }}
                className="w-full rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] px-3.5 py-2.5 text-base sm:text-sm focus:border-[#143A2E] focus:bg-white focus:outline-none min-h-[44px]"
              >
                {properties.length === 0 ? (
                  <option value="HYD-001">
                    HYD-001 — Banjara Hills 2BHK (GHMC)
                  </option>
                ) : (
                  properties.map((p) => (
                    <option key={p.property_id} value={p.property_id}>
                      {p.property_id} — {p.name} ({p.zone})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="wizard-room"
                  className="block text-xs font-medium text-slate-600"
                >
                  Room or area
                </label>
                <button
                  type="button"
                  onClick={() => setShowAddRoom((v) => !v)}
                  className="inline-flex items-center min-h-[44px] px-2 text-xs font-semibold text-[#143A2E] hover:underline"
                >
                  {showAddRoom ? "Cancel" : "+ Add room"}
                </button>
              </div>
              <select
                id="wizard-room"
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                className="w-full rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] px-3.5 py-2.5 text-base sm:text-sm focus:border-[#143A2E] focus:bg-white focus:outline-none min-h-[44px]"
              >
                {availableRooms.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              {showAddRoom && (
                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={newRoomInput}
                    onChange={(e) => setNewRoomInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddCustomRoom();
                      }
                    }}
                    placeholder="e.g. Balcony, Pooja Room"
                    className="flex-1 min-w-0 rounded-xl border border-[#E2E5DF] bg-white px-3 py-2 text-base sm:text-sm focus:border-[#143A2E] focus:outline-none min-h-[44px]"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomRoom}
                    disabled={!newRoomInput.trim()}
                    className="rounded-xl bg-[#143A2E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0F2D24] disabled:opacity-50 min-h-[44px] shrink-0"
                  >
                    Add
                  </button>
                </div>
              )}
            </div>
          </div>

          {showAddProperty && (
            <form
              onSubmit={(e) => void handleQuickCreateProperty(e)}
              className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3"
            >
              <p className="text-xs font-semibold text-[#143A2E]">
                Add a new property
              </p>
              {propFormError && (
                <p className="text-xs text-rose-700">{propFormError}</p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={newPropName}
                  onChange={(e) => setNewPropName(e.target.value)}
                  placeholder="Property name (e.g. Gachibowli 3BHK)"
                  required
                  className="rounded-xl border border-[#E2E5DF] bg-white px-3 py-2 text-base sm:text-sm focus:border-[#143A2E] focus:outline-none min-h-[44px]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newPropCity}
                    onChange={(e) => setNewPropCity(e.target.value)}
                    placeholder="City"
                    className="rounded-xl border border-[#E2E5DF] bg-white px-3 py-2 text-base sm:text-sm focus:border-[#143A2E] focus:outline-none min-h-[44px]"
                  />
                  <select
                    value={newPropZone}
                    onChange={(e) =>
                      setNewPropZone(e.target.value as "GHMC" | "Non-GHMC")
                    }
                    className="rounded-xl border border-[#E2E5DF] bg-white px-2.5 py-2 text-base sm:text-sm focus:border-[#143A2E] focus:outline-none min-h-[44px]"
                  >
                    <option value="GHMC">GHMC</option>
                    <option value="Non-GHMC">Non-GHMC</option>
                  </select>
                </div>
              </div>
              <input
                type="text"
                value={newPropRooms}
                onChange={(e) => setNewPropRooms(e.target.value)}
                placeholder="Rooms (comma-separated, e.g. Hall, Balcony, Pooja Room)"
                className="w-full rounded-xl border border-[#E2E5DF] bg-white px-3 py-2 text-base sm:text-sm focus:border-[#143A2E] focus:outline-none min-h-[44px]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddProperty(false)}
                  className="rounded-xl border border-[#E2E5DF] bg-white px-3.5 py-2 text-xs font-medium text-slate-700 min-h-[44px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingProp}
                  className="rounded-xl bg-[#143A2E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0F2D24] disabled:opacity-60 min-h-[44px]"
                >
                  {creatingProp ? "Saving..." : "Save property"}
                </button>
              </div>
            </form>
          )}

          <div className="rounded-xl border border-[#E2E5DF] bg-[#F7F7F4]/70 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-[#18231F]">
                  Baseline photo
                </p>
                <p className="text-xs text-slate-600">
                  Upload a JPG or PNG, or load the HYD-001 clean wall baseline.
                </p>
              </div>
              <button
                type="button"
                onClick={useSyntheticBaseline}
                className="inline-flex items-center justify-center rounded-xl border border-[#143A2E] bg-white px-3.5 py-2 text-xs font-semibold text-[#143A2E] hover:bg-emerald-50 min-h-[44px]"
              >
                Use HYD-001 baseline
              </button>
            </div>

            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                handleBaselineUpload(e.target.files?.[0] ?? null);
                e.currentTarget.value = "";
              }}
              className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-[#143A2E] file:px-3.5 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-[#0F2D24]"
            />

            {baselinePreview && (
              <div className="overflow-hidden rounded-xl border border-[#E2E5DF] bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={baselinePreview}
                  alt="Baseline wall preview"
                  className="w-full max-h-60 object-cover"
                />
                <div className="px-3 py-2 text-xs text-slate-600 flex items-center justify-between">
                  <span>
                    {baselineFile
                      ? baselineFile.name
                      : "HYD-001 synthetic baseline wall"}
                  </span>
                  <span className="text-emerald-700 font-medium">Ready</span>
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center justify-center rounded-xl bg-[#143A2E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0F2D24] min-h-[44px]"
            >
              Continue to evidence
            </button>
          </div>
        </section>
      )}

      {/* STEP 2: Current Evidence & Visual Compare */}
      {step === 2 && (
        <section className="rounded-2xl border border-[#E2E5DF] bg-white p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-[#143A2E]">
              Current photo and visual comparison
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Upload a current inspection photo or load a synthetic fixture.
              Blurry photos are flagged instead of guessed.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleCurrentPreset("hyd001_current_wall")}
              disabled={comparing}
              className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold border transition-colors min-h-[44px] ${
                currentPreset === "hyd001_current_wall"
                  ? "bg-[#143A2E] text-white border-[#143A2E]"
                  : "bg-[#F7F7F4] text-[#143A2E] border-[#E2E5DF] hover:bg-emerald-50"
              }`}
            >
              Use damp wall photo
            </button>
            <button
              type="button"
              onClick={() => handleCurrentPreset("hyd001_blurry_fixture")}
              disabled={comparing}
              className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold border transition-colors min-h-[44px] ${
                currentPreset === "hyd001_blurry_fixture"
                  ? "bg-amber-700 text-white border-amber-700"
                  : "bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100"
              }`}
            >
              Load blurry photo test
            </button>
          </div>

          <div className="rounded-xl border border-[#E2E5DF] bg-[#F7F7F4]/70 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <label
                htmlFor="step2-room"
                className="text-xs font-medium text-slate-700"
              >
                Room for this issue
              </label>
              <div className="flex items-center gap-2">
                <select
                  id="step2-room"
                  value={room}
                  onChange={(e) => setRoom(e.target.value)}
                  className="rounded-lg border border-[#E2E5DF] bg-white px-3 py-1.5 text-base sm:text-sm font-medium text-[#18231F] focus:border-[#143A2E] focus:outline-none min-h-[44px]"
                >
                  {availableRooms.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setShowAddRoom((v) => !v)}
                  className="rounded-lg border border-[#E2E5DF] bg-white px-3 py-1.5 text-xs font-semibold text-[#143A2E] hover:bg-emerald-50 min-h-[44px]"
                >
                  + Room
                </button>
              </div>
            </div>

            {showAddRoom && (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newRoomInput}
                  onChange={(e) => setNewRoomInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddCustomRoom();
                    }
                  }}
                  placeholder="Add custom room (e.g. Pooja Room, Utility, Terrace)"
                  className="flex-1 min-w-0 rounded-lg border border-[#E2E5DF] bg-white px-3 py-1.5 text-base sm:text-sm focus:border-[#143A2E] focus:outline-none min-h-[44px]"
                />
                <button
                  type="button"
                  onClick={handleAddCustomRoom}
                  disabled={!newRoomInput.trim()}
                  className="rounded-lg bg-[#143A2E] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0F2D24] disabled:opacity-50 min-h-[44px] shrink-0"
                >
                  Add
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="inline-flex items-center justify-center rounded-xl bg-[#143A2E] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0F2D24] cursor-pointer min-h-[44px] transition-colors">
                {currentPreview ? "Retake photo (camera)" : "Take photo (camera)"}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  disabled={comparing}
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    e.currentTarget.value = "";
                    handleCurrentUpload(f);
                  }}
                  className="sr-only"
                />
              </label>

              <label className="inline-flex items-center justify-center rounded-xl border border-[#143A2E] bg-white px-4 py-2.5 text-xs font-semibold text-[#143A2E] hover:bg-emerald-50 cursor-pointer min-h-[44px] transition-colors">
                {currentPreview ? "Choose another photo" : "Upload from gallery"}
                <input
                  type="file"
                  accept="image/*"
                  disabled={comparing}
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    e.currentTarget.value = "";
                    handleCurrentUpload(f);
                  }}
                  className="sr-only"
                />
              </label>
            </div>

            {currentPreview && (
              <div className="grid grid-cols-2 gap-3 pt-2">
                <div className="rounded-xl overflow-hidden border border-[#E2E5DF] bg-white">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={baselinePreview}
                    alt="Baseline"
                    className="w-full h-36 object-cover"
                  />
                  <div className="px-2.5 py-1.5 text-xs text-slate-600">
                    Baseline
                  </div>
                </div>
                <div className="rounded-xl overflow-hidden border border-[#E2E5DF] bg-white">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    key={currentPreview}
                    src={currentPreview}
                    alt="Current"
                    className="w-full h-36 object-cover"
                  />
                  <div className="px-2.5 py-1.5 text-xs text-slate-600 truncate">
                    Current · {room} ({currentFile?.name ?? currentPreset})
                  </div>
                </div>
              </div>
            )}
          </div>

          {comparing && (
            <div className="rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] p-4 text-sm text-[#143A2E] font-medium">
              Comparing baseline and current inspection images...
            </div>
          )}

          {compareError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800"
            >
              {compareError}
            </div>
          )}

          {compareResult && (
            <div className="space-y-3">
              {compareResult.unable_to_assess && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
                  <p className="text-xs font-semibold">
                    Unable to assess — image quality warning
                  </p>
                  <p className="mt-1 text-xs leading-relaxed">
                    {compareResult.warning ||
                      "The submitted photo is too blurry for reliable defect verification. Retake a sharp, well-lit photo before approving repairs."}
                  </p>
                </div>
              )}

              {compareResult.findings.map((f, idx) => (
                <div
                  key={f.finding_id ?? f.defect_id ?? idx}
                  className="rounded-xl border border-[#E2E5DF] bg-white p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-[#143A2E]">
                        {f.room}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="text-sm font-semibold text-[#18231F] capitalize">
                        {f.defect_type.replaceAll("_", " ")}
                      </span>
                    </div>
                    <SeverityPill severity={String(f.severity)} />
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    {f.visible_change || f.description}
                  </p>
                  {f.uncertainty_note && (
                    <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                      <strong>Uncertainty:</strong> {f.uncertainty_note}
                    </p>
                  )}
                  {(f.recommended_next_inspection ||
                    f.recommended_repair_scope) && (
                    <p className="text-xs text-slate-600">
                      <strong>Next step:</strong>{" "}
                      {f.recommended_next_inspection ||
                        f.recommended_repair_scope}
                    </p>
                  )}
                </div>
              ))}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
                <p className="text-xs text-emerald-950 font-medium">
                  Issue checked and saved ({loggedIssues.length} logged). Want to
                  inspect another spot or room?
                </p>
                <button
                  type="button"
                  onClick={handleStartAnotherIssue}
                  className="inline-flex items-center justify-center rounded-xl bg-[#143A2E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0F2D24] min-h-[44px]"
                >
                  + Add another issue
                </button>
              </div>
            </div>
          )}

          {loggedIssues.length > 0 && (
            <div className="rounded-xl border border-[#E2E5DF] bg-[#F7F7F4]/60 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-[#143A2E] uppercase tracking-wide">
                  Logged issues ({loggedIssues.length})
                </h3>
                {!compareResult && (
                  <span className="text-xs text-slate-600">
                    Ready for next photo above
                  </span>
                )}
              </div>
              <div className="space-y-2">
                {loggedIssues.map((item, i) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-3 rounded-xl border border-[#E2E5DF] bg-white p-2.5"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.photoPreview}
                      alt={`Issue ${i + 1} in ${item.room}`}
                      className="h-12 w-14 rounded-lg object-cover border border-[#E2E5DF] shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-[#18231F] truncate">
                        Issue #{i + 1} · {item.room}
                      </p>
                      <p className="text-xs text-slate-600 truncate">
                        {item.compareResult.findings.length} finding(s) ·{" "}
                        {item.photoLabel}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveLoggedIssue(item.id)}
                      className="inline-flex items-center min-h-[44px] px-3 text-xs font-medium text-rose-700 hover:underline shrink-0"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="rounded-xl border border-[#E2E5DF] bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-[#F7F7F4] min-h-[44px]"
            >
              Back to baseline
            </button>
            <button
              type="button"
              onClick={() => setStep(3)}
              className="rounded-xl bg-[#143A2E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0F2D24] min-h-[44px]"
            >
              Continue to quotation
            </button>
          </div>
        </section>
      )}

      {/* STEP 3: Quotation Upload, Preview/Edit & Run Audit */}
      {step === 3 && (
        <section className="rounded-2xl border border-[#E2E5DF] bg-white p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-[#143A2E]">
              Contractor quotation and audit
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Upload a PDF or photo quote, or load a synthetic fixture, review
              the extracted lines, and run the Python Decimal audit.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                handleQuotePreset("hyd001_contractor_quote_30000")
              }
              disabled={extracting}
              className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold border transition-colors min-h-[44px] ${
                quotePreset === "hyd001_contractor_quote_30000"
                  ? "bg-[#143A2E] text-white border-[#143A2E]"
                  : "bg-[#F7F7F4] text-[#143A2E] border-[#E2E5DF] hover:bg-emerald-50"
              }`}
            >
              Use ₹30,000 quote
            </button>
            <button
              type="button"
              onClick={() => handleQuotePreset("hyd001_bad_math_quote")}
              disabled={extracting}
              className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold border transition-colors min-h-[44px] ${
                quotePreset === "hyd001_bad_math_quote"
                  ? "bg-rose-700 text-white border-rose-700"
                  : "bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100"
              }`}
            >
              Load bad-math quote
            </button>
          </div>

          <div className="rounded-xl border border-[#E2E5DF] bg-[#F7F7F4]/70 p-4 space-y-2">
            <label className="block text-xs font-medium text-slate-700">
              Or upload a contractor quotation (PDF, PNG, or JPG)
            </label>
            <input
              type="file"
              accept=".pdf,image/*"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                e.currentTarget.value = "";
                handleQuoteUpload(f);
              }}
              className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-[#143A2E] file:px-3.5 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-[#0F2D24]"
            />
            {quoteFile && (
              <p className="text-xs text-slate-600">
                Selected file: <strong>{quoteFile.name}</strong>
              </p>
            )}
          </div>

          {extracting && (
            <div className="rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] p-4 text-sm text-[#143A2E] font-medium">
              Extracting contractor line items...
            </div>
          )}

          {extractError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800"
            >
              {extractError}
            </div>
          )}

          {arithmeticPreview && !arithmeticPreview.is_valid && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-rose-900 space-y-1">
              <p className="text-xs font-semibold">
                Arithmetic discrepancy detected
              </p>
              <ul className="list-disc pl-5 text-xs space-y-0.5">
                {arithmeticPreview.discrepancies.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
            </div>
          )}

          {quotation && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[#18231F] tabular-nums">
                    Extracted quotation lines ({quotation.lines.length})
                  </h3>
                  <p className="text-xs text-slate-600 tabular-nums">
                    {quotation.contractor_name || "Contractor estimate"} · Grand
                    total:{" "}
                    <strong className="text-[#143A2E]">
                      {formatINR(quotation.quoted_grand_total)}
                    </strong>
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                {quotation.lines.map((line, idx) => (
                  <div
                    key={`${line.line_id}-${idx}`}
                    className="rounded-xl border border-[#E2E5DF] bg-[#F7F7F4]/50 p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-[#143A2E]">
                        {line.line_id}
                      </span>
                      <input
                        type="text"
                        value={line.description}
                        onChange={(e) =>
                          updateLine(idx, "description", e.target.value)
                        }
                        aria-label={`Line ${line.line_id} description`}
                        className="flex-1 rounded-lg border border-[#E2E5DF] bg-white px-2.5 py-1.5 text-base sm:text-sm font-medium min-h-[44px]"
                      />
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div>
                        <label className="text-xs text-slate-600">Qty</label>
                        <input
                          type="number"
                          step="any"
                          value={line.quantity}
                          onChange={(e) =>
                            updateLine(idx, "quantity", e.target.value)
                          }
                          className="w-full rounded-lg border border-[#E2E5DF] bg-white px-2.5 py-1.5 text-base sm:text-sm tabular-nums min-h-[44px]"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-slate-600">Unit</label>
                        <input
                          type="text"
                          value={line.unit}
                          onChange={(e) =>
                            updateLine(idx, "unit", e.target.value)
                          }
                          className="w-full rounded-lg border border-[#E2E5DF] bg-white px-2.5 py-1.5 text-base sm:text-sm min-h-[44px]"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-slate-600">
                          Unit rate (₹)
                        </label>
                        <input
                          type="number"
                          step="any"
                          value={line.unit_rate}
                          onChange={(e) =>
                            updateLine(idx, "unit_rate", e.target.value)
                          }
                          className="w-full rounded-lg border border-[#E2E5DF] bg-white px-2.5 py-1.5 text-base sm:text-sm tabular-nums min-h-[44px]"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-slate-600">
                          Line total (₹)
                        </label>
                        <input
                          type="number"
                          step="any"
                          value={line.quoted_line_total}
                          onChange={(e) =>
                            updateLine(idx, "quoted_line_total", e.target.value)
                          }
                          className="w-full rounded-lg border border-[#E2E5DF] bg-white px-2.5 py-1.5 text-base sm:text-sm font-semibold tabular-nums min-h-[44px]"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {runError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800"
            >
              {runError}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="rounded-xl border border-[#E2E5DF] bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-[#F7F7F4] min-h-[44px]"
            >
              Back to evidence
            </button>
            <button
              type="button"
              disabled={!quotation || runningAudit}
              onClick={() => void handleRunAudit()}
              className="rounded-xl bg-[#143A2E] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#0F2D24] disabled:opacity-50 min-h-[44px]"
            >
              {runningAudit ? "Running audit..." : "Run audit"}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

export default function NewAuditWizardPage() {
  return (
    <Suspense
      fallback={
        <div className="h-64 rounded-2xl bg-white border border-[#E2E5DF] animate-pulse" />
      }
    >
      <NewAuditWizardInner />
    </Suspense>
  );
}
