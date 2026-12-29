import { getStoredOwner } from "@/lib/auth";
import type {
  AuditDetail,
  AuditListResponse,
  CaretakerInvite,
  CompareResponse,
  CreatePropertyPayload,
  DemoAuditResponse,
  EditableQuotationLine,
  ExtractedQuotation,
  ExtractQuotationResponse,
  HealthResponse,
  InspectionFinding,
  OwnerProfile,
  PropertyDetail,
  PropertyListResponse,
  PropertySummary,
  RepairRequestDraft,
  SoRListResponse,
} from "@/types/audit";

function withOwnerHeaders(init?: RequestInit): RequestInit {
  const headers = new Headers(init?.headers);
  const owner = getStoredOwner();
  if (owner?.owner_id && !headers.has("X-Owner-Id")) {
    headers.set("X-Owner-Id", owner.owner_id);
  }
  return {
    ...init,
    headers,
  };
}

function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  return fetch(input, withOwnerHeaders(init));
}

async function parseError(res: Response): Promise<string> {
  try {
    const data = await res.json();
    if (typeof data?.detail === "string") return data.detail;
    if (Array.isArray(data?.detail)) {
      return data.detail
        .map((d: { msg?: string }) => d.msg || JSON.stringify(d))
        .join("; ");
    }
    if (typeof data?.message === "string") return data.message;
  } catch {
    // ignore JSON parse failure
  }
  return `Request failed with HTTP ${res.status}`;
}

export async function getHealth(): Promise<HealthResponse> {
  const res = await apiFetch("/api/health", { cache: "no-store" });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function getSoRList(): Promise<SoRListResponse> {
  const res = await apiFetch("/api/v1/sor", { cache: "no-store" });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function getProperties(): Promise<PropertyListResponse> {
  const res = await apiFetch("/api/v1/properties", { cache: "no-store" });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function createProperty(
  payload: CreatePropertyPayload
): Promise<PropertySummary> {
  const res = await apiFetch("/api/v1/properties", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function getPropertyDetail(id: string): Promise<PropertyDetail> {
  const res = await apiFetch(`/api/v1/properties/${encodeURIComponent(id)}`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function getAudits(): Promise<AuditListResponse> {
  const res = await apiFetch("/api/v1/audits", { cache: "no-store" });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

function hydrateDemoToAuditDetail(
  demo: DemoAuditResponse,
  auditId: string
): AuditDetail {
  const extractedLines: EditableQuotationLine[] = demo.line_audits.map((l) => ({
    line_id: l.line_id,
    description: l.description,
    room_or_area: l.room,
    quantity: l.quoted_quantity,
    unit: l.quoted_unit,
    unit_rate: l.quoted_unit_rate,
    quoted_line_total: l.quoted_line_total,
    matched_sor_code: l.sor_item_code,
  }));

  const defaultFindings: InspectionFinding[] = [
    {
      finding_id: "DEF-01",
      room: "Bedroom",
      surface: "Interior plaster wall",
      defect_type: "dampness_and_peeling_paint",
      visible_change:
        "New moisture discoloration, flaking emulsion paint, and exposed putty patch along the lower-mid bedroom wall compared to baseline.",
      severity: "moderate",
      uncertainty_note:
        "Surface dampness is clearly visible, but concealed plumbing pipe condition behind the wall cannot be confirmed from surface photographs alone.",
      recommended_next_inspection:
        "Perform a non-destructive moisture meter check or pressure test on the adjacent bathroom wall before approving lump-sum concealed plumbing work.",
      evidence_reference: "hyd001_baseline_wall.png -> hyd001_current_wall.png",
      confidence: "high",
      image_quality_ok: true,
    },
  ];

  return {
    ...demo,
    audit_id: auditId,
    created_at: new Date().toISOString(),
    analysis_mode: "deterministic_demo",
    inspection_findings: defaultFindings,
    extracted_quotation: {
      quotation_id: "DHW-HYD001-2026",
      contractor_name: "Deccan Home Works & Interiors (Synthetic Demo)",
      property_address: demo.property_name,
      city: demo.city,
      zone: demo.zone,
      currency: demo.currency,
      quoted_subtotal: demo.arithmetic_check.quoted_subtotal,
      quoted_grand_total: demo.arithmetic_check.quoted_grand_total,
      taxes_included_in_line_items: true,
      additional_taxes: "0.00",
      other_charges: "0.00",
      lines: extractedLines,
    },
    tool_trace: [
      {
        step: 1,
        tool_name: "compare_inspection_images",
        agent: "InspectionSubagent",
        model: "gemini-4-hydrogen",
        status: "completed",
        summary: "Compared baseline vs current bedroom wall photos.",
      },
      {
        step: 2,
        tool_name: "extract_contractor_quotation",
        agent: "QuotationSubagent",
        model: "gemini-4-hydrogen",
        status: "completed",
        summary: `Extracted ${demo.line_audits.length} line items totaling INR ${demo.summary.quoted_total}.`,
      },
      {
        step: 3,
        tool_name: "lookup_telangana_sor",
        agent: "PricingEngine",
        model: "Python Decimal",
        status: "completed",
        summary: "Matched line items against Telangana SoR 2026-27 (GHMC).",
      },
      {
        step: 4,
        tool_name: "run_deterministic_pricing_audit",
        agent: "PricingEngine",
        model: "Python Decimal",
        status: "completed",
        summary: `Verified arithmetic and calculated -15% to +25% reference bands.`,
      },
      {
        step: 5,
        tool_name: "draft_owner_repair_request",
        agent: "GharAuditOrchestrator",
        model: "gemini-4-neon",
        status: "completed",
        summary: "Prepared owner-editable clarification message.",
      },
    ],
    repair_request_draft: buildFallbackRepairDraft(demo),
  };
}

export function buildFallbackRepairDraft(
  audit: DemoAuditResponse
): RepairRequestDraft {
  const flaggedLines = audit.line_audits.filter(
    (l) =>
      l.pricing_status !== "within_reference_range" || !l.evidence_supported
  );

  const bulletLines = flaggedLines
    .map(
      (l, i) =>
        `${i + 1}. [${l.line_id}] ${l.description} (Quoted ₹${l.quoted_line_total}): ${
          !l.evidence_supported
            ? "Please share photo/site evidence confirming this scope is required."
            : l.pricing_status === "above_reference_range"
            ? `Quoted rate is above our Telangana SoR 2026-27 (GHMC) reference band (₹${l.band_low}–₹${l.band_high}). Please share rate breakup.`
            : "Please provide an itemized quantity, unit, and material/labour breakup instead of a lump-sum figure."
        }`
    )
    .join("\n");

  const whatsappText = [
    `Hello,`,
    `Thank you for sharing the repair quotation for ${audit.property_name} (${audit.property_id}) totaling ₹${audit.summary.quoted_total}.`,
    ``,
    `Before I approve the work, could you please clarify the following items based on my inspection photos and Telangana SoR 2026-27 (GHMC) reference check:`,
    bulletLines ||
      "1. Please confirm the itemized material brand and labour breakdown.",
    ``,
    `Please send the revised itemized estimate so we can finalize the scope. Thank you.`,
  ].join("\n");

  const emailSubject = `Clarification Requested: Repair Quotation for ${audit.property_name} (${audit.property_id})`;
  const emailBody = [
    `Dear Contractor,`,
    ``,
    `Thank you for submitting the repair quotation for ${audit.property_name} (${audit.property_id}) with a quoted total of ₹${audit.summary.quoted_total}.`,
    ``,
    `After reviewing the inspection photos alongside Telangana SoR 2026-27 (GHMC) reference benchmarks, I would appreciate clarification and an itemized revision on the following lines before approving work:`,
    ``,
    bulletLines ||
      "1. Please confirm the itemized material and labour breakdown.",
    ``,
    `Once we align on the scope and itemized rates, I will confirm approval in writing.`,
    ``,
    `Best regards,`,
    `Property Owner`,
  ].join("\n");

  return {
    channel: "whatsapp",
    whatsapp_text: whatsappText,
    email_subject: emailSubject,
    email_body: emailBody,
    owner_notice:
      "Owner-controlled action: GharAudit AI never contacts contractors, approves work, or makes payments automatically.",
  };
}

export async function getAuditDetail(id: string): Promise<AuditDetail> {
  const res = await apiFetch(`/api/v1/audits/${encodeURIComponent(id)}`, {
    cache: "no-store",
  });
  if (res.ok) {
    const data: AuditDetail = await res.json();
    if (!data.repair_request_draft) {
      data.repair_request_draft = buildFallbackRepairDraft(data);
    }
    return data;
  }

  // Fallback to canonical HYD-001 demo endpoint if requested
  if (id.toLowerCase() === "hyd-001" || id.toLowerCase() === "demo") {
    const demoRes = await apiFetch("/api/v1/demo/hyd-001", { cache: "no-store" });
    if (demoRes.ok) {
      const demo: DemoAuditResponse = await demoRes.json();
      return hydrateDemoToAuditDetail(demo, "hyd-001");
    }
  }

  throw new Error(await parseError(res));
}

export async function compareInspectionImages(
  formData: FormData
): Promise<CompareResponse> {
  const res = await apiFetch("/api/v1/audits/compare", {
    method: "POST",
    body: formData,
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function extractQuotationFile(
  formData: FormData
): Promise<ExtractQuotationResponse> {
  const res = await apiFetch("/api/v1/audits/extract-quotation", {
    method: "POST",
    body: formData,
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export interface RunAuditPayload {
  property_id: string;
  room?: string;
  zone?: "GHMC" | "Non-GHMC" | string;
  baseline_image_url?: string;
  current_image_url?: string;
  inspection_findings?: InspectionFinding[];
  quotation: ExtractedQuotation;
}

export async function runDeterministicAudit(
  payload: RunAuditPayload
): Promise<AuditDetail> {
  const res = await apiFetch("/api/v1/audits/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function updateAuditQuotation(
  auditId: string,
  quotation: ExtractedQuotation
): Promise<AuditDetail> {
  const res = await apiFetch(
    `/api/v1/audits/${encodeURIComponent(auditId)}/quotation`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(quotation),
    }
  );
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function regenerateRepairRequest(
  auditId: string,
  channel: "whatsapp" | "email"
): Promise<RepairRequestDraft> {
  const res = await apiFetch(
    `/api/v1/audits/${encodeURIComponent(auditId)}/repair-request`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel }),
    }
  );
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function loginTestOwner(payload: {
  name: string;
  email: string;
}): Promise<OwnerProfile> {
  const res = await apiFetch("/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res));
  const data = (await res.json()) as Partial<OwnerProfile>;
  return {
    owner_id: String(data.owner_id || "demo-owner"),
    name: String(data.name || payload.name),
    email: String(data.email || payload.email),
    is_demo: Boolean(data.is_demo ?? false),
  };
}

export async function createCaretakerInvite(
  propertyId: string,
  payload?: { note?: string; caretaker_name?: string }
): Promise<CaretakerInvite> {
  const res = await apiFetch(
    `/api/v1/properties/${encodeURIComponent(propertyId)}/caretaker-invite`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload ?? {}),
    }
  );
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function getCaretakerWalkthrough(
  token: string
): Promise<CaretakerInvite> {
  const res = await fetch(`/api/v1/walkthrough/${encodeURIComponent(token)}`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}
