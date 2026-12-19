import type { ReactNode } from "react";
import { env } from "@/config/env";
import { db } from "@/db/client";
import { getCalendarStatus } from "@/features/calendar/calendarConnection";
import { bindDbActor } from "@/server/bindDbActor";
import { createContext } from "@/server/trpc/context";
import { SettingsHeading } from "../SettingsHeading";
import { SettingsPage } from "../SettingsSurface";
import { CalendarSyncClient } from "./CalendarSyncClient";
import { CALENDAR_SYNC_STRINGS } from "./strings";

export const metadata = { title: CALENDAR_SYNC_STRINGS.title };

const STATUS_TIMEOUT_MS = 5000;

export default async function CalendarSyncPage({
  searchParams,
}: {
  searchParams: Promise<{ connect?: string }>;
}): Promise<ReactNode> {
  const { actor } = bindDbActor(await createContext());
  if (actor === null) {
    return <p className="text-sm text-destructive">{CALENDAR_SYNC_STRINGS.requiresAuth}</p>;
  }
  const calendar = await getCalendarStatus(db, actor.id, AbortSignal.timeout(STATUS_TIMEOUT_MS));
  const { connect } = await searchParams;
  return (
    <SettingsPage>
      <SettingsHeading
        title={CALENDAR_SYNC_STRINGS.title}
        description={CALENDAR_SYNC_STRINGS.intro}
      />
      <CalendarSyncClient
        googleConfigured={env.googleConfigured}
        connectFailed={connect === "error"}
        calendar={
          calendar === null
            ? null
            : {
                emailAddress: calendar.emailAddress,
                status: calendar.status,
                lastSyncAtIso: calendar.lastSyncAt?.toISOString() ?? null,
                lastErrorId: calendar.lastErrorId,
              }
        }
      />
    </SettingsPage>
  );
}
