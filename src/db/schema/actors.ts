import { sql } from "drizzle-orm";
import { pgEnum, text, uuid } from "drizzle-orm/pg-core";
import { ACTOR_TYPES } from "@/constants/actors";

export const actorTypeEnum = pgEnum("actor_type", ACTOR_TYPES);

export function currentActorTypeColumn(name: string) {
  return actorTypeEnum(name).notNull().default(sql`wd_current_actor_type()::actor_type`);
}

export function currentActorIdColumn(name: string) {
  return uuid(name).default(sql`wd_current_actor_id()`);
}

export function currentActorLabelColumn(name: string) {
  return text(name).default(sql`wd_current_actor_label()`);
}

export function currentViaClientColumn(name: string) {
  return text(name).default(sql`wd_current_via_client()`);
}
