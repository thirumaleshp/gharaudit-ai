export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  orchestrator_model: string;
  orchestrator_thinking_level: string;
  subagent_model: string;
  subagent_thinking_level: string;
  gemini_configured: boolean;
  sor_records_loaded: number;
  sor_edition: string;
  sor_record_status: string;
  live?: {
    model: string;
  };
}

export type PricingStatus =
  | "within_reference_range"
  | "above_reference_range"
  | "below_reference_range"
  | "needs_clarification"
  | "unverified";

export type DefectSeverity =
  | "low"
  | "moderate"
  | "high"
  | "critical"
  | "unable_to_assess";

export interface SoRRecord {
  item_code: string;
  edition: string;
  part: string;
  official_description: string;
  unit: string;
  base_rate: string;
  labour_component: string;
  material_component: string;
  includes_overheads: boolean;
  includes_gst: boolean;
  is_composite: boolean;
  locality_allowance_eligible: boolean;
  overheads_profit_eligible: boolean;
  source_page: string;
  source_url: string;
  record_status: string;
}

export interface SoRListResponse {
  edition: string;
  source_url: string;
  record_status: string;
  count: number;
  items: SoRRecord[];
}

export interface PropertySummary {
  property_id: string;
  name: string;
  city: string;
  zone: "GHMC" | "Non-GHMC" | string;
  rooms: string[];
  health_status?: string;
  audit_count?: number;
  latest_audit_id?: string | null;
  latest_quoted_total?: string | null;
  latest_flagged_amount?: string | null;
  created_at?: string;
}

export interface PropertyListResponse {
  count: number;
  items: PropertySummary[];
}

export interface CreatePropertyPayload {
  name: string;
  city: string;
  zone: "GHMC" | "Non-GHMC";
  rooms: string[];
}

export interface TimelineEvent {
  event_id?: string;
  stage?: string;
  title: string;
  date?: string;
  timestamp?: string;
  summary: string;
  status?: string;
  audit_id?: string | null;
  media_url?: string | null;
}

export interface AuditSummaryCard {
  audit_id: string;
  property_id: string;
  property_name: string;
  city?: string;
  zone?: string;
  created_at?: string;
  analysis_mode?: string;
  quoted_total: string;
  verified_reference_total: string;
  flagged_amount: string;
  total_lines?: number;
  flagged_lines_count?: number;
  arithmetic_valid?: boolean;
  status?: string;
  is_synthetic_demo?: boolean;
}

export interface AuditListResponse {
  count: number;
  items: AuditSummaryCard[];
}

export interface PropertyDetail extends PropertySummary {
  timeline: TimelineEvent[];
  audits: AuditSummaryCard[];
}

export interface LineAuditItem {
  line_id: string;
  description: string;
  room: string;
  quoted_quantity: string;
  quoted_unit: string;
  normalized_unit: string | null;
  quoted_unit_rate: string;
  quoted_line_total: string;
  sor_item_code: string | null;
  sor_description: string | null;
  sor_unit: string | null;
  converted_quantity: string | null;
  sor_base_rate: string | null;
  ghmc_labour_allowance: string | null;
  overheads_profit_allowance: string | null;
  effective_sor_unit_rate: string | null;
  reference_total: string | null;
  band_low: string | null;
  band_high: string | null;
  variance_amount: string | null;
  variance_percent: string | null;
  pricing_status: PricingStatus;
  evidence_supported: boolean;
  evidence_note: string;
  explanation: string;
  source_page?: string | null;
  source_url?: string | null;
  record_status?: string | null;
}

export interface InspectionFinding {
  finding_id?: string;
  defect_id?: string;
  room: string;
  surface?: string;
  defect_type: string;
  visible_change?: string;
  description?: string;
  severity: DefectSeverity | string;
  uncertainty_note?: string | null;
  recommended_next_inspection?: string | null;
  recommended_repair_scope?: string | null;
  evidence_reference?: string | null;
  confidence?: string | null;
  image_quality_ok?: boolean;
}

export interface EditableQuotationLine {
  line_id: string;
  description: string;
  room_or_area: string;
  quantity: string;
  unit: string;
  unit_rate: string;
  quoted_line_total: string;
  matched_sor_code: string | null;
}

export interface ExtractedQuotation {
  quotation_id?: string;
  contractor_name?: string | null;
  property_address?: string | null;
  city?: string;
  zone?: string;
  currency?: string;
  quote_date?: string | null;
  quoted_subtotal?: string;
  quoted_grand_total?: string;
  taxes_included_in_line_items?: boolean;
  additional_taxes?: string;
  other_charges?: string;
  lines: EditableQuotationLine[];
  raw_notes?: string | null;
}

export interface ToolTraceStep {
  step?: number;
  tool_name: string;
  agent?: string;
  model?: string;
  status?: string;
  duration_ms?: number | null;
  summary: string;
  timestamp?: string;
}

export interface RepairRequestDraft {
  channel?: "whatsapp" | "email" | string;
  subject?: string;
  whatsapp_text?: string;
  email_subject?: string;
  email_body?: string;
  body?: string;
  generated_at?: string;
  owner_notice?: string;
}

export interface DemoAuditResponse {
  property_id: string;
  property_name: string;
  city: string;
  zone: string;
  currency: string;
  execution_mode?: "live_gemini" | "synthetic_fallback" | string;
  is_synthetic_demo: boolean;
  sor_record_status: string;
  disclaimer: string;
  media: {
    baseline_wall_url: string;
    current_wall_url: string;
    blurry_fixture_url?: string;
    quotation_pdf_url?: string;
    bad_math_pdf_url?: string;
  };
  arithmetic_check: {
    is_valid: boolean;
    computed_subtotal: string;
    quoted_subtotal: string;
    computed_grand_total: string;
    quoted_grand_total: string;
    discrepancies: string[];
  };
  summary: {
    quoted_total: string;
    verified_reference_total: string;
    flagged_amount: string;
    potential_overcharge_low: string;
    potential_overcharge_high: string;
    total_lines: number;
    within_range_count: number;
    above_range_count: number;
    below_range_count: number;
    needs_clarification_count: number;
    unverified_count: number;
    unsupported_by_evidence_count: number;
  };
  line_audits: LineAuditItem[];
}

export interface AuditDetail extends DemoAuditResponse {
  audit_id: string;
  created_at?: string;
  analysis_mode?: string;
  inspection_findings?: InspectionFinding[];
  extracted_quotation?: ExtractedQuotation;
  tool_trace?: ToolTraceStep[];
  repair_request_draft?: RepairRequestDraft;
  sor_sources?: SoRRecord[];
}

export interface CompareResponse {
  analysis_mode?: string;
  room?: string;
  baseline_image_url?: string;
  current_image_url?: string;
  unable_to_assess?: boolean;
  warning?: string | null;
  summary?: string;
  findings: InspectionFinding[];
}

export interface ExtractQuotationResponse {
  analysis_mode?: string;
  source_filename?: string;
  quotation: ExtractedQuotation;
  arithmetic_preview?: {
    is_valid: boolean;
    discrepancies: string[];
  };
}

export type LiveExecutionMode = "live_gemini" | "unavailable" | string;

export interface LiveSessionStatusMessage {
  type: "session_status";
  execution_mode: LiveExecutionMode;
  model?: string;
  message: string;
}

export interface LiveAudioMessage {
  type: "audio";
  data: string;
}

export interface LiveTranscriptMessage {
  type: "transcript";
  role: "user" | "assistant";
  text: string;
  finished: boolean;
}

export interface LiveInterruptedMessage {
  type: "interrupted";
}

export interface LiveErrorMessage {
  type: "error";
  message: string;
}

export interface LiveEvidenceItem {
  id: string;
  room: string;
  defect_type: string;
  severity: string;
  sharpness_ok: boolean;
  sharpness_label?: string;
  image_url?: string | null;
  note?: string | null;
  captured_at: string;
}

export interface LiveSoRBenchmark {
  id: string;
  item_code: string;
  description: string;
  unit: string;
  band_low: string | number;
  band_high: string | number;
  effective_rate?: string | number | null;
  zone?: string;
  record_status: string;
}

export interface LiveToolEventMessage {
  type: "tool_event";
  tool:
    | "capture_evidence_frame"
    | "get_baseline_context"
    | "lookup_live_sor_benchmark"
    | "finalize_live_inspection"
    | string;
  payload: Record<string, unknown>;
}

export type LiveServerMessage =
  | LiveSessionStatusMessage
  | LiveAudioMessage
  | LiveTranscriptMessage
  | LiveInterruptedMessage
  | LiveToolEventMessage
  | LiveErrorMessage;

export interface LiveCaptionEntry {
  id: string;
  role: "user" | "assistant";
  text: string;
  finished: boolean;
}

export interface OwnerProfile {
  owner_id: string;
  name: string;
  email: string;
  is_demo: boolean;
}

export interface CaretakerInvite {
  token: string;
  property_id: string;
  property_name: string;
  city?: string;
  zone?: string;
  rooms?: string[];
  note?: string | null;
  caretaker_name?: string | null;
  walkthrough_url?: string;
  created_at?: string;
  expires_at?: string | null;
  owner_name?: string | null;
}

export type LiveLanguage = "en" | "te" | "hi" | "hinglish";
