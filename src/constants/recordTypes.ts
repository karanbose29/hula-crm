export const RECORD_TYPES = ["buyer", "vendor", "other", "unclassified"] as const;
export type RecordType = (typeof RECORD_TYPES)[number];

export const PIPELINE_RECORD_TYPES = ["buyer", "vendor"] as const;
export type PipelineRecordType = (typeof PIPELINE_RECORD_TYPES)[number];

export const RECORD_SCOPES = ["all", "buyer", "vendor"] as const;
export type RecordScope = (typeof RECORD_SCOPES)[number];

export const STAGE_CLOSE_STATUSES = ["won", "lost"] as const;
export type StageCloseStatus = (typeof STAGE_CLOSE_STATUSES)[number];

export const RECORD_ACCESS_ACTIONS = ["view", "list", "export"] as const;
export type RecordAccessAction = (typeof RECORD_ACCESS_ACTIONS)[number];

export const VENDOR_PIPELINE_NAME = "Vendor onboarding";
export const VENDOR_ONBOARDING_ROLE_NAME = "Vendor onboarding";

export const VENDOR_ONBOARDING_STAGES: ReadonlyArray<{
  name: string;
  closesAs: StageCloseStatus | null;
}> = [
  { name: "Invited", closesAs: null },
  { name: "Started (draft)", closesAs: null },
  { name: "Submitted", closesAs: null },
  { name: "Under review", closesAs: null },
  { name: "Corrections requested", closesAs: null },
  { name: "Approved", closesAs: "won" },
  { name: "Declined", closesAs: "lost" },
  { name: "Not interested / no response", closesAs: "lost" },
];

export const VENDOR_ONBOARDING_FLAGS = [
  "deal.create",
  "contact.create",
  "activity.create",
  "deal.edit_any",
  "contact.edit_any",
  "activity.edit_any",
  "activity.delete_own",
] as const;

export const VENDOR_SCOPE_TRPC_ROUTERS: ReadonlySet<string> = new Set([
  "identity",
  "realtime",
  "pipeline",
  "deal",
  "contacts",
  "customFields",
  "collaboration",
  "activities",
  "labels",
  "files",
  "notifications",
  "oauth",
  "savedFilters",
  "search",
  "version",
]);

export const VENDOR_SCOPE_MCP_TOOLS: ReadonlySet<string> = new Set([
  "add_note",
  "complete_activity",
  "create_activity",
  "create_deal",
  "create_organization",
  "create_person",
  "get_activity",
  "get_deal",
  "get_organization",
  "get_person",
  "get_pipeline",
  "list_activities",
  "list_deals",
  "list_organizations",
  "list_persons",
  "list_pipelines",
  "move_deal_stage",
  "pipeline_summary",
  "search",
  "update_activity",
  "update_deal",
  "update_organization",
  "update_person",
]);
