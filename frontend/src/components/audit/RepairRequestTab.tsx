"use client";

import { useEffect, useState } from "react";
import { buildFallbackRepairDraft, regenerateRepairRequest } from "@/lib/api";
import { formatINR } from "@/lib/format";
import type { AuditDetail, RepairRequestDraft } from "@/types/audit";

type Channel = "whatsapp" | "email";

type ExtendedRepairDraft = RepairRequestDraft & {
  whatsapp?: string;
  email?: string;
  draft_text?: string;
};

function getWhatsappText(d: ExtendedRepairDraft): string {
  return (
    d.whatsapp_text ||
    d.whatsapp ||
    (d.channel === "whatsapp" ? d.draft_text : "") ||
    d.body ||
    ""
  );
}

function getEmailBody(d: ExtendedRepairDraft): string {
  return (
    d.email_body ||
    d.email ||
    (d.channel === "email" ? d.draft_text : "") ||
    d.body ||
    ""
  );
}

export default function RepairRequestTab({ audit }: { audit: AuditDetail }) {
  const initialDraft = (audit.repair_request_draft ??
    buildFallbackRepairDraft(audit)) as ExtendedRepairDraft;

  const [channel, setChannel] = useState<Channel>("whatsapp");
  const [whatsappText, setWhatsappText] = useState(() =>
    getWhatsappText(initialDraft)
  );
  const [emailSubject, setEmailSubject] = useState(
    initialDraft.email_subject ||
      initialDraft.subject ||
      `Clarification Requested: ${audit.property_name}`
  );
  const [emailBody, setEmailBody] = useState(() => getEmailBody(initialDraft));
  const [regenerating, setRegenerating] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const d = (audit.repair_request_draft ??
      buildFallbackRepairDraft(audit)) as ExtendedRepairDraft;
    setWhatsappText(getWhatsappText(d));
    setEmailSubject(
      d.email_subject ||
        d.subject ||
        `Clarification Requested: ${audit.property_name}`
    );
    setEmailBody(getEmailBody(d));
  }, [audit]);

  const handleRegenerate = async () => {
    setRegenerating(true);
    setError(null);
    try {
      const res = (await regenerateRepairRequest(
        audit.audit_id,
        channel
      )) as ExtendedRepairDraft;
      const nextText =
        res.draft_text || res.whatsapp_text || res.email_body || res.body || "";
      if (channel === "whatsapp") {
        setWhatsappText(
          res.whatsapp_text || res.whatsapp || nextText || whatsappText
        );
      } else {
        if (res.email_subject || res.subject) {
          setEmailSubject(res.email_subject || res.subject || emailSubject);
        }
        setEmailBody(res.email_body || res.email || nextText || emailBody);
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

  const draftText = channel === "whatsapp" ? whatsappText : emailBody;
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(
    whatsappText || draftText
  )}`;
  const mailtoHref = `mailto:?subject=${encodeURIComponent(
    emailSubject
  )}&body=${encodeURIComponent(emailBody)}`;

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
              Edit the message below, then send directly on WhatsApp or open in
              your email app.
            </p>
          </div>

          {/* Format Switcher */}
          <div className="inline-flex rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] p-1 self-start">
            <button
              type="button"
              onClick={() => setChannel("whatsapp")}
              className={`rounded-lg px-3.5 py-2 text-xs font-medium min-h-[44px] transition-colors ${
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
              className={`rounded-lg px-3.5 py-2 text-xs font-medium min-h-[44px] transition-colors ${
                channel === "email"
                  ? "bg-[#143A2E] text-white"
                  : "text-slate-700 hover:text-[#143A2E]"
              }`}
            >
              Email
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
          <div className="flex flex-col sm:flex-row flex-wrap gap-2.5">
            {channel === "email" && (
              <a
                href={mailtoHref}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#143A2E] px-4 py-3 text-sm font-semibold text-white hover:bg-[#0F2D24] transition-colors min-h-[44px]"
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
                  <rect width="20" height="16" x="2" y="4" rx="2" />
                  <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                </svg>
                <span>Open in Email</span>
              </a>
            )}

            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className={`flex-1 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition-colors min-h-[44px] ${
                channel === "whatsapp"
                  ? "bg-[#143A2E] text-white hover:bg-[#0F2D24]"
                  : "border border-[#143A2E] bg-white text-[#143A2E] hover:bg-[#F7F7F4]"
              }`}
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
                <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
              </svg>
              <span>Send on WhatsApp</span>
            </a>

            <button
              type="button"
              onClick={() => void handleCopy(channel)}
              className="inline-flex items-center justify-center rounded-xl border border-[#143A2E] bg-white px-4 py-3 text-sm font-semibold text-[#143A2E] hover:bg-[#F7F7F4] transition-colors min-h-[44px]"
            >
              Copy Draft
            </button>

            <button
              type="button"
              disabled={regenerating}
              onClick={() => void handleRegenerate()}
              className="inline-flex items-center justify-center rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] px-4 py-3 text-sm font-semibold text-[#18231F] hover:border-[#143A2E] hover:text-[#143A2E] disabled:opacity-50 transition-colors min-h-[44px]"
            >
              {regenerating ? "Regenerating..." : "Regenerate"}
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
