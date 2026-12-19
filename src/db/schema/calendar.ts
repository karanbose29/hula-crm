import {
  customType,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { CALENDAR_ACCOUNT_STATUS } from "@/constants/calendar";
import { activities } from "./activities";
import { citext, users } from "./identity";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });
export const calendarAccountStatus = pgEnum("calendar_account_status", CALENDAR_ACCOUNT_STATUS);

export const calendarAccounts = pgTable("calendar_accounts", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id)
    .unique(),
  emailAddress: citext("email_address").notNull(),
  refreshTokenEnc: bytea("refresh_token_enc"),
  scopes: jsonb("scopes").notNull().default("[]"),
  status: calendarAccountStatus("status").notNull().default("connected"),
  lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
  lastFullSyncAt: timestamp("last_full_sync_at", { withTimezone: true }),
  updatedCursor: timestamp("updated_cursor", { withTimezone: true }),
  lastErrorId: text("last_error_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const calendarEventLinks = pgTable(
  "calendar_event_links",
  {
    activityId: uuid("activity_id")
      .primaryKey()
      .references(() => activities.id),
    accountId: uuid("account_id")
      .notNull()
      .references(() => calendarAccounts.id, { onDelete: "cascade" }),
    googleEventId: text("google_event_id").notNull(),
    googleUpdatedAt: timestamp("google_updated_at", { withTimezone: true }).notNull(),
  },
  (t) => [unique("calendar_event_links_account_event_uq").on(t.accountId, t.googleEventId)],
);
