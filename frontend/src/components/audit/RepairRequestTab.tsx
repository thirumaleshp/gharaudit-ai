"use client";

import { useEffect, useState } from "react";
import { buildFallbackRepairDraft, regenerateRepairRequest } from "@/lib/api";
import { formatINR } from "@/lib/format";
import type { AuditDetail } from "@/types/audit";

type Channel = "whatsapp" | "email";

export default function RepairRequestTab({ audit }: { audit: AuditDetail }) {
  const initialDraft =
    audit.repair_request_draft ?? buildFallbackRepairDraft(audit);

  const [channel, setChannel] = useState<Channel>("whatsapp");
  const [whatsappText, setWhatsappText] = useState(
    initialDraft.whatsapp_text || initialDraft.body || ""
  );
  const [emailSubject, setEmailSubject] = useState(
    initialDraft.email_subject ||
      initialDraft.subject ||
      `Clarification Requested: ${audit.property_name}`
  );
  const [emailBody, setEmailBody] = useState(
    initialDraft.email_body || initialDraft.body || ""
  );
  const [regenerating, setRegenerating] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const d = audit.repair_request_draft ?? buildFallbackRepairDraft(audit);
    setWhatsappText(d.whatsapp_text || d.body || "");
    setEmailSubject(
      d.email_subject ||
        d.subject ||
        `Clarification Requested: ${audit.property_name}`
    );
    setEmailBody(d.email_body || d.body || "");
  }, [audit]);

  const handleRegenerate = async () => {
    setRegenerating(true);
    setError(null);
    try {
      const draft = await regenerateRepairRequest(audit.audit_id, channel);
      if (channel === "whatsapp") {
        setWhatsappText(draft.whatsapp_text || draft.body || whatsappText);
      } else {
        if (draft.email_subject || draft.subject) {
          setEmailSubject(draft.email_subject || draft.subject || emailSubject);
        }
        setEmailBody(draft.email_body || draft.body || emailBody);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not regenerate draft right now."
      );
    } finally {
      setRegenerating(false);
    }
  };

  const handleCopy = async (target: Channel) => {
    const textToCopy =
      target === "whatsapp"
        ? whatsappText
        : `Subject: ${emailSubject}\n\n${emailBody}`;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(
        target === "whatsapp"
          ? "Copied WhatsApp message to clipboard."
          : "Copied email subject and body to clipboard."
      );
      setTimeout(() => setCopied(null), 3500);
    } catch {
      setCopied("Clipboard blocked by browser. Select and copy the text.");
      setTimeout(() => setCopied(null), 4000);
    }
  };

  const flaggedLines = audit.line_audits.filter(
    (l) =>
      l.pricing_status !== "within_reference_range" || !l.evidence_supported
  );

  return (
    <div className="space-y-5">
      {/* Audit Summary Ledger */}
      <section className="rounded-2xl border border-[#E2E5DF] bg-white p-5 sm:p-6 space-y-3">
        <h2 className="text-base font-semibold text-[#143A2E]">
          Audit summary
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs tabular-nums">
          <div className="rounded-xl bg-[#F7F7F4] border border-[#E2E5DF] p-3.5">
            <span className="text-slate-600 block">Contractor quote</span>
            <span className="text-lg font-semibold text-[#18231F] mt-0.5 block">
              {formatINR(audit.summary.quoted_total)}
            </span>
          </div>
          <div className="rounded-xl bg-[#F7F7F4] border border-[#E2E5DF] p-3.5">
            <span className="text-slate-600 block">
              Telangana SoR reference
            </span>
            <span className="text-lg font-semibold text-[#143A2E] mt-0.5 block">
              {formatINR(audit.summary.verified_reference_total)}
            </span>
          </div>
          <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3.5">
            <span className="text-amber-900 block">
              Flagged for clarification
            </span>
            <span className="text-lg font-semibold text-amber-950 mt-0.5 block">
              {formatINR(audit.summary.flagged_amount)} ({flaggedLines.length}{" "}
              lines)
            </span>
          </div>
        </div>
      </section>

      {/* Owner-Editable Repair Request Composer */}
      <section className="rounded-2xl border border-[#E2E5DF] bg-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#143A2E]">
              Contractor clarification draft
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Edit the draft below before copying to WhatsApp or email.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Format Switcher */}
            <div className="inline-flex rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] p-1">
              <button
                type="button"
                onClick={() => setChannel("whatsapp")}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-medium min-h-[38px] transition-colors ${
                  channel === "whatsapp"
                    ? "bg-[#143A2E] text-white"
                    : "text-slate-700 hover:text-[#143A2E]"
                }`}
              >
                WhatsApp
              </button>
              <button
                type="button"
                onClick={() => setChannel("email")}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-medium min-h-[38px] transition-colors ${
                  channel === "email"
                    ? "bg-[#143A2E] text-white"
                    : "text-slate-700 hover:text-[#143A2E]"
                }`}
              >
                Email
              </button>
            </div>

            <button
              type="button"
              disabled={regenerating}
              onClick={() => void handleRegenerate()}
              className="rounded-xl border border-[#143A2E] bg-white px-3.5 py-2 text-xs font-semibold text-[#143A2E] hover:bg-emerald-50 disabled:opacity-50 min-h-[44px]"
            >
              {regenerating ? "Regenerating..." : "Regenerate draft"}
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            {error}
          </div>
        )}

        {channel === "email" && (
          <div>
            <label
              htmlFor="email-subject"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Email subject
            </label>
            <input
              id="email-subject"
              type="text"
              value={emailSubject}
              onChange={(e) => setEmailSubject(e.target.value)}
              className="w-full rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] px-3.5 py-2.5 text-sm focus:border-[#143A2E] focus:bg-white focus:outline-none min-h-[44px]"
            />
          </div>
        )}

        <div>
          <label
            htmlFor="repair-request-body"
            className="block text-xs font-medium text-slate-600 mb-1"
          >
            {channel === "whatsapp" ? "WhatsApp message" : "Email body"}
          </label>
          <textarea
            id="repair-request-body"
            rows={11}
            value={channel === "whatsapp" ? whatsappText : emailBody}
            onChange={(e) =>
              channel === "whatsapp"
                ? setWhatsappText(e.target.value)
                : setEmailBody(e.target.value)
            }
            className="w-full rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] p-3.5 text-sm leading-relaxed text-[#18231F] focus:border-[#143A2E] focus:bg-white focus:outline-none font-sans"
          />
        </div>

        {copied && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900"
          >
            {copied}
          </div>
        )}

        <div className="space-y-2.5 pt-1">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={() => void handleCopy("whatsapp")}
              className="flex-1 inline-flex items-center justify-center rounded-xl bg-[#143A2E] px-4 py-3 text-sm font-semibold text-white hover:bg-[#0F2D24] min-h-[44px]"
            >
              Copy for WhatsApp
            </button>
            <button
              type="button"
              onClick={() => void handleCopy("email")}
              className="flex-1 inline-flex items-center justify-center rounded-xl border border-[#143A2E] bg-white px-4 py-3 text-sm font-semibold text-[#143A2E] hover:bg-emerald-50 min-h-[44px]"
            >
              Copy for email
            </button>
          </div>
          <p className="text-xs text-slate-600">
            Review and send yourself — GharAudit AI never contacts contractors.
          </p>
        </div>
      </section>
    </div>
  );
}
