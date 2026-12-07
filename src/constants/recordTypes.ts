export const RECORD_TYPES = ["buyer", "vendor", "other", "unclassified"] as const;
export type RecordType = (typeof RECORD_TYPES)[number];

export const PIPELINE_RECORD_TYPES = ["buyer", "vendor"] as const;
export type PipelineRecordType = (typeof PIPELINE_RECORD_TYPES)[number];

export const RECORD_SCOPES = ["all", "vendor"] as const;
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
