import { pgEnum } from "drizzle-orm/pg-core";
import {
  PIPELINE_RECORD_TYPES,
  RECORD_ACCESS_ACTIONS,
  RECORD_SCOPES,
  RECORD_TYPES,
  STAGE_CLOSE_STATUSES,
} from "@/constants/recordTypes";

export const recordTypeEnum = pgEnum("record_type", RECORD_TYPES);
export const pipelineRecordTypeEnum = pgEnum("pipeline_record_type", PIPELINE_RECORD_TYPES);
export const recordScopeEnum = pgEnum("record_scope", RECORD_SCOPES);
export const stageCloseStatusEnum = pgEnum("stage_close_status", STAGE_CLOSE_STATUSES);
export const recordAccessActionEnum = pgEnum("record_access_action", RECORD_ACCESS_ACTIONS);
