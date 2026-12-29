"use client";

import { useEffect, useMemo, useState } from "react";
import { updateAuditQuotation } from "@/lib/api";
import { formatINR, formatSignedINR } from "@/lib/format";
import type {
  AuditDetail,
  EditableQuotationLine,
  ExtractedQuotation,
} from "@/types/audit";

interface Props {
  audit: AuditDetail;
  onAuditUpdated: (updated: AuditDetail) => void;
}

function deriveLines(audit: AuditDetail): EditableQuotationLine[] {
  if (audit.extracted_quotation?.lines?.length) {
    return audit.extracted_quotation.lines.map((l) => ({
      line_id: l.line_id,
      description: l.description,
      room_or_area: l.room_or_area || "General",
      quantity: String(l.quantity ?? "1"),
      unit: l.unit || "L.S.",
      unit_rate: String(l.unit_rate ?? "0"),
      quoted_line_total: String(l.quoted_line_total ?? "0"),
      matched_sor_code: l.matched_sor_code ?? null,
    }));
  }
  return audit.line_audits.map((l) => ({
    line_id: l.line_id,
    description: l.description,
    room_or_area: l.room || "General",
    quantity: l.quoted_quantity,
    unit: l.quoted_unit,
    unit_rate: l.quoted_unit_rate,
    quoted_line_total: l.quoted_line_total,
    matched_sor_code: l.sor_item_code,
  }));
}

export default function QuotationReviewTab({ audit, onAuditUpdated }: Props) {
  const [lines, setLines] = useState<EditableQuotationLine[]>(() =>
    deriveLines(audit)
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);

  useEffect(() => {
    setLines(deriveLines(audit));
  }, [audit]);

  const savedLines = useMemo(() => deriveLines(audit), [audit]);
  const savedTotal = Number(audit.summary.quoted_total) || 0;

  const computedTotal = lines.reduce(
    (sum, l) => sum + (Number(l.quoted_line_total) || 0),
    0
  );

  const draftDelta = computedTotal - savedTotal;
  const hasUnsavedChanges = useMemo(
    () => JSON.stringify(lines) !== JSON.stringify(savedLines),
    [lines, savedLines]
  );

  const updateField = (
    idx: number,
    field: keyof EditableQuotationLine,
    value: string
  ) => {
    setConfirmation(null);
    setLines((prev) =>
      prev.map((line, i) => {
        if (i !== idx) return line;
        const next: EditableQuotationLine = {
          ...line,
          [field]: field === "matched_sor_code" ? value.trim() || null : value,
        };
        if (field === "quantity" || field === "unit_rate") {
          const q = Number(next.quantity);
          const r = Number(next.unit_rate);
          if (!Number.isNaN(q) && !Number.isNaN(r)) {
            next.quoted_line_total = (q * r).toFixed(2);
          }
        }
        return next;
      })
    );
  };

  const addLine = () => {
    setConfirmation(null);
    const nextNum = lines.length + 1;
    setLines((prev) => [
      ...prev,
      {
        line_id: `L${nextNum}`,
        description: "New repair line item",
        room_or_area: "Bedroom",
        quantity: "1",
        unit: "sqft",
        unit_rate: "0.00",
        quoted_line_total: "0.00",
        matched_sor_code: null,
      },
    ]);
  };

  const removeLine = (idx: number) => {
    if (lines.length <= 1) return;
    setConfirmation(null);
    setLines((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleRerunAudit = async () => {
    setSaving(true);
    setError(null);
    setConfirmation(null);
    const previousTotal = savedTotal;
    try {
      const subtotalStr = computedTotal.toFixed(2);
      const payload: ExtractedQuotation = {
        quotation_id:
          audit.extracted_quotation?.quotation_id ?? `Q-${audit.audit_id}`,
        contractor_name:
          audit.extracted_quotation?.contractor_name ?? "Contractor",
        property_address: audit.property_name,
        city: audit.city,
        zone: audit.zone,
        currency: audit.currency || "INR",
        taxes_included_in_line_items:
          audit.extracted_quotation?.taxes_included_in_line_items ?? true,
        additional_taxes: audit.extracted_quotation?.additional_taxes ?? "0.00",
        other_charges: audit.extracted_quotation?.other_charges ?? "0.00",
        quoted_subtotal: subtotalStr,
        quoted_grand_total: subtotalStr,
        lines,
      };
      const updated = await updateAuditQuotation(audit.audit_id, payload);
      onAuditUpdated(updated);
      const nextTotal = Number(updated.summary.quoted_total) || 0;
      const change = nextTotal - previousTotal;
      if (Math.abs(change) >= 0.01) {
        setConfirmation(
          `Audit recalculated: quoted total changed from ${formatINR(
            previousTotal
          )} to ${formatINR(nextTotal)} (${formatSignedINR(
            change
          )}). Flagged amount is now ${formatINR(
            updated.summary.flagged_amount
          )}.`
        );
      } else {
        setConfirmation(
          `Audit recalculated: quoted total remains ${formatINR(
            nextTotal
          )} and flagged amount is ${formatINR(updated.summary.flagged_amount)}.`
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not recalculate pricing audit."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Action Bar */}
      <section className="rounded-2xl border border-[#E2E5DF] bg-white p-4 sm:p-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-[#143A2E]">
            Extracted quotation lines
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Correct extracted values or test a revised quote, then recalculate
            the Python Decimal pricing audit.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={addLine}
            className="rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] px-3.5 py-2.5 text-sm font-medium text-[#143A2E] hover:bg-emerald-50 min-h-[44px]"
          >
            Add line
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleRerunAudit()}
            className="rounded-xl bg-[#143A2E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0F2D24] disabled:opacity-50 min-h-[44px]"
          >
            {saving ? "Recalculating..." : "Recalculate audit"}
          </button>
        </div>
      </section>

      {confirmation && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 tabular-nums"
        >
          {confirmation}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"
        >
          {error}
        </div>
      )}

      {/* Editable Line Cards */}
      <div className="space-y-3">
        {lines.map((line, idx) => (
          <div
            key={`${line.line_id}-${idx}`}
            className="rounded-2xl border border-[#E2E5DF] bg-white p-4 sm:p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-xs font-semibold text-[#143A2E]">
                  {line.line_id}
                </span>
                <input
                  type="text"
                  value={line.room_or_area}
                  onChange={(e) =>
                    updateField(idx, "room_or_area", e.target.value)
                  }
                  placeholder="Room"
                  aria-label={`${line.line_id} room`}
                  className="w-32 sm:w-44 rounded-lg border border-[#E2E5DF] bg-[#F7F7F4] px-2.5 py-1.5 text-base sm:text-sm font-medium min-h-[44px]"
                />
              </div>

              {lines.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeLine(idx)}
                  className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 min-h-[44px]"
                >
                  Remove line
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Work description
              </label>
              <input
                type="text"
                value={line.description}
                onChange={(e) =>
                  updateField(idx, "description", e.target.value)
                }
                className="w-full rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] px-3 py-2 text-base sm:text-sm text-[#18231F] focus:border-[#143A2E] focus:bg-white focus:outline-none min-h-[44px]"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Quantity
                </label>
                <input
                  type="number"
                  step="any"
                  value={line.quantity}
                  onChange={(e) => updateField(idx, "quantity", e.target.value)}
                  className="w-full rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] px-3 py-2 text-base sm:text-sm tabular-nums focus:border-[#143A2E] focus:bg-white focus:outline-none min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Unit
                </label>
                <input
                  type="text"
                  value={line.unit}
                  onChange={(e) => updateField(idx, "unit", e.target.value)}
                  className="w-full rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] px-3 py-2 text-base sm:text-sm focus:border-[#143A2E] focus:bg-white focus:outline-none min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Unit rate (₹)
                </label>
                <input
                  type="number"
                  step="any"
                  value={line.unit_rate}
                  onChange={(e) =>
                    updateField(idx, "unit_rate", e.target.value)
                  }
                  className="w-full rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] px-3 py-2 text-base sm:text-sm tabular-nums focus:border-[#143A2E] focus:bg-white focus:outline-none min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Line total (₹)
                </label>
                <input
                  type="number"
                  step="any"
                  value={line.quoted_line_total}
                  onChange={(e) =>
                    updateField(idx, "quoted_line_total", e.target.value)
                  }
                  className="w-full rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] px-3 py-2 text-base sm:text-sm font-semibold tabular-nums focus:border-[#143A2E] focus:bg-white focus:outline-none min-h-[44px]"
                />
              </div>

              <div className="col-span-2 sm:col-span-1">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  SoR code
                </label>
                <input
                  type="text"
                  value={line.matched_sor_code ?? ""}
                  onChange={(e) =>
                    updateField(idx, "matched_sor_code", e.target.value)
                  }
                  placeholder="Optional"
                  className="w-full rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] px-3 py-2 text-base sm:text-sm font-mono focus:border-[#143A2E] focus:bg-white focus:outline-none min-h-[44px]"
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Live Total & Inline Delta Footer */}
      <div className="rounded-2xl border border-[#E2E5DF] bg-[#143A2E] text-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="tabular-nums">
          <p className="text-xs text-emerald-100/90">
            Edited quotation subtotal ({lines.length} lines)
          </p>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mt-0.5">
            <p className="text-2xl font-semibold">
              {formatINR(computedTotal)}
            </p>
            {hasUnsavedChanges && (
              <span className="text-xs font-medium text-emerald-200">
                {Math.abs(draftDelta) >= 0.01
                  ? `${formatSignedINR(draftDelta)} vs saved ${formatINR(
                      savedTotal
                    )}`
                  : "Unsaved line edits"}
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleRerunAudit()}
          className="rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-[#143A2E] hover:bg-emerald-50 disabled:opacity-50 min-h-[44px] shrink-0"
        >
          {saving ? "Recalculating..." : "Recalculate audit"}
        </button>
      </div>
    </div>
  );
}
