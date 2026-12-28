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
}

export type PricingStatus =
  | "within_reference_range"
  | "above_reference_range"
  | "below_reference_range"
  | "needs_clarification"
  | "unverified";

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
}

export interface DemoAuditResponse {
  property_id: string;
  property_name: string;
  city: string;
  zone: string;
  currency: string;
  is_synthetic_demo: boolean;
  sor_record_status: string;
  disclaimer: string;
  media: {
    baseline_wall_url: string;
    current_wall_url: string;
    blurry_fixture_url: string;
    quotation_pdf_url: string;
    bad_math_pdf_url: string;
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
