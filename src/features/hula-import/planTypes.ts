import type { LegacyCurrencyValue } from "@/types/legacyCurrency";

export const IMPORT_SOURCE_KEY = "hula_canonical";
export const VENDOR_IMPORT_PIPELINE = "Vendor (Bigin import)";
export const UNNAMED = {
  organization: "Unnamed organization",
  person: "Unnamed contact",
  deal: "Untitled deal",
} as const;

export const ENTITY_KEYS = [
  "organization",
  "person",
  "deal",
  "note",
  "activity",
  "stage_history",
] as const;
export type EntityKey = (typeof ENTITY_KEYS)[number];
export type SideType = "buyer" | "vendor" | "other" | "unclassified";
export type CustomValues = Record<string, string>;

export interface PlanContext {
  ownerIds: Map<string, string>;
  fallbackUserId: string;
  existing: Record<EntityKey, Map<string, string>>;
  newId: () => string;
}

export interface PlannedOrg {
  id: string;
  cid: string;
  name: string;
  domain: string | null;
  address: Record<string, string> | null;
  labels: string[];
  recordType: SideType;
  ownerId: string;
  createdAt: Date | null;
  customFields: CustomValues;
}

export interface PlannedPerson {
  id: string;
  cid: string;
  name: string;
  firstName: string | null;
  lastName: string | null;
  primaryEmail: string | null;
  emails: { label: string; value: string; primary?: boolean }[];
  phones: { label: string; value: string; primary?: boolean }[];
  phonesE164: { e164: string; sourceValue: string }[];
  orgId: string | null;
  labels: string[];
  recordType: SideType;
  ownerId: string;
  createdAt: Date | null;
  customFields: CustomValues;
}

export interface PlannedDeal {
  id: string;
  cid: string;
  title: string;
  status: "open" | "won" | "lost";
  value: string | null;
  legacyCurrencyValue: (LegacyCurrencyValue & Record<string, unknown>) | null;
  expectedCloseDate: string | null;
  labels: string[];
  sourceChannel: string | null;
  lostReason: string | null;
  wonTime: Date | null;
  lostTime: Date | null;
  pipelineKey: string;
  stageName: string;
  personId: string | null;
  orgId: string | null;
  ownerId: string;
  createdAt: Date | null;
  customFields: CustomValues;
}

export interface PlannedPipeline {
  key: string;
  name: string;
  recordType: "buyer" | "vendor";
  stages: string[];
}

export interface PlannedNote {
  id: string;
  cid: string;
  entityType: "organization" | "person" | "deal";
  entityId: string;
  body: string;
  authorId: string;
  createdAt: Date | null;
}

export interface PlannedActivity {
  id: string;
  cid: string;
  typeName: string;
  subject: string;
  dueAt: Date | null;
  allDay: boolean;
  done: boolean;
  doneAt: Date | null;
  priority: string | null;
  note: string | null;
  ownerId: string;
  dealId: string | null;
  personId: string | null;
  orgId: string | null;
  createdAt: Date | null;
}

export interface PlannedStageChange {
  id: string;
  cid: string;
  dealId: string;
  stage: string;
  at: Date | null;
}

export interface ImportPlan {
  organizations: PlannedOrg[];
  persons: PlannedPerson[];
  deals: PlannedDeal[];
  pipelines: PlannedPipeline[];
  notes: PlannedNote[];
  activities: PlannedActivity[];
  stageHistory: PlannedStageChange[];
  customFieldNames: Record<"organization" | "person" | "deal", string[]>;
}

export interface PlanReport {
  issues: string[];
  unmappedOwners: Record<string, number>;
  skipped: Record<string, number>;
}
