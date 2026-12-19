"use client";
import { CalendarDays } from "lucide-react";
import { useRouter } from "next/navigation";
import type React from "react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import type { CalendarAccountStatus } from "@/constants/calendar";
import { ERROR_IDS } from "@/constants/errorIds";
import { connectCalendarStart, disconnectCalendarAction } from "@/features/calendar/actions";
import { readCsrfToken } from "@/utils/csrfCookie";
import {
  SettingsCard,
  SettingsCardBody,
  SettingsCardFooter,
  SettingsCardHeader,
} from "../SettingsSurface";
import { CALENDAR_SYNC_STRINGS as S } from "./strings";

export interface CalendarView {
  emailAddress: string;
  status: CalendarAccountStatus;
  lastSyncAtIso: string | null;
  lastErrorId: string | null;
}

const STATUS_LABEL: Record<CalendarAccountStatus, string> = {
  connected: S.statusConnected,
  error: S.statusError,
  disconnected: S.statusDisconnected,
};

const DOT_CLASS: Record<CalendarAccountStatus, string> = {
  connected: "bg-success",
  error: "bg-warning",
  disconnected: "bg-muted-foreground/40",
};

function connectError(errorId: string): string {
  return errorId === ERROR_IDS.CALENDAR_NOT_CONFIGURED ? S.notConfigured : S.actionError;
}

function CalendarDetails({ calendar }: { calendar: CalendarView | null }): React.ReactNode {
  if (calendar === null) return <p className="text-sm text-muted-foreground">{S.notConnected}</p>;
  return (
    <>
      <p className="text-sm text-muted-foreground">{S.connectedAs(calendar.emailAddress)}</p>
      <p className="text-sm text-muted-foreground">
        {calendar.lastSyncAtIso === null
          ? S.neverSynced
          : S.lastSynced(new Date(calendar.lastSyncAtIso).toLocaleString())}
      </p>
      {calendar.lastErrorId !== null && calendar.status !== "disconnected" ? (
        <p className="text-sm text-destructive">
          {S.lastErrorLabel}: {calendar.lastErrorId}
        </p>
      ) : null}
    </>
  );
}

function ActionButton(props: {
  calendar: CalendarView | null;
  pending: boolean;
  googleConfigured: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
}): React.ReactNode {
  if (props.calendar?.status === "connected") {
    return (
      <Button type="button" variant="outline" disabled={props.pending} onClick={props.onDisconnect}>
        {props.pending ? S.disconnecting : S.disconnect}
      </Button>
    );
  }
  if (!props.googleConfigured)
    return <p className="text-sm text-muted-foreground">{S.notConfigured}</p>;
  return (
    <Button type="button" disabled={props.pending} onClick={props.onConnect}>
      {props.pending ? S.connecting : props.calendar === null ? S.connect : S.reconnect}
    </Button>
  );
}

export function CalendarSyncClient({
  calendar,
  googleConfigured,
  connectFailed = false,
}: {
  calendar: CalendarView | null;
  googleConfigured: boolean;
  connectFailed?: boolean;
}): React.ReactNode {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(connectFailed ? S.connectFailed : null);
  const status = calendar?.status ?? "disconnected";

  async function connect(): Promise<void> {
    setPending(true);
    setError(null);
    const r = await connectCalendarStart().catch(() => null);
    if (r?.ok === true) {
      window.location.href = r.value.url;
      return;
    }
    setPending(false);
    setError(r === null ? S.actionError : connectError(r.error.id));
  }

  async function disconnect(): Promise<void> {
    setPending(true);
    setError(null);
    const r = await disconnectCalendarAction(readCsrfToken()).catch(() => null);
    setPending(false);
    if (r?.ok === true) router.refresh();
    else setError(S.actionError);
  }

  return (
    <SettingsCard>
      <SettingsCardHeader
        icon={<CalendarDays className="size-4" aria-hidden="true" />}
        title={S.cardTitle}
        description={S.cardDescription}
      />
      <SettingsCardBody>
        <div className="mb-1 flex items-center gap-2">
          <span
            aria-hidden="true"
            className={`inline-block h-2 w-2 rounded-full ${DOT_CLASS[status]}`}
          />
          <span className="text-sm font-medium">{STATUS_LABEL[status]}</span>
        </div>
        <CalendarDetails calendar={calendar} />
        <p className="mt-3 text-sm text-muted-foreground">{S.rules}</p>
      </SettingsCardBody>
      <SettingsCardFooter>
        {error !== null ? (
          <span role="alert" className="mr-auto text-sm text-destructive">
            {error}
          </span>
        ) : null}
        <ActionButton
          calendar={calendar}
          pending={pending}
          googleConfigured={googleConfigured}
          onConnect={() => void connect()}
          onDisconnect={() => void disconnect()}
        />
      </SettingsCardFooter>
    </SettingsCard>
  );
}
