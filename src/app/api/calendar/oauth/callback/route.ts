import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { env } from "@/config/env";
import { CALENDAR_OAUTH_STATE_COOKIE } from "@/constants/calendar";
import { PGBOSS_QUEUE_CALENDAR_SYNC } from "@/constants/jobNames";
import { calendarOAuthDeps } from "@/features/calendar/calendarOAuthHttp";
import { completeCalendarConnect } from "@/features/calendar/completeCalendarConnect";
import { requireBoss } from "@/jobs/requireBoss";
import { bindDbActor } from "@/server/bindDbActor";
import { createContext } from "@/server/trpc/context";

const CALLBACK_TIMEOUT_MS = 10_000;

async function enqueueSync(): Promise<void> {
  const boss = requireBoss();
  if (boss === null) return;
  await boss.send(PGBOSS_QUEUE_CALENDAR_SYNC, {});
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const signal = AbortSignal.timeout(CALLBACK_TIMEOUT_MS);
  const ctx = bindDbActor(await createContext());
  if (ctx.session === null) return NextResponse.redirect(new URL("/login", env.BASE_URL));
  const jar = await cookies();
  const stateCookie = jar.get(CALENDAR_OAUTH_STATE_COOKIE)?.value;
  jar.delete(CALENDAR_OAUTH_STATE_COOKIE);
  const outcome = await completeCalendarConnect({
    db: ctx.db,
    signal,
    userId: ctx.session.userId,
    query: Object.fromEntries(req.nextUrl.searchParams),
    stateCookie,
    deps: calendarOAuthDeps(),
    enqueueSync,
  }).catch((e: unknown) => {
    signal.throwIfAborted();
    console.error("[calendar/oauth/callback] failed:", e instanceof Error ? e.name : "unknown");
    return "error" as const;
  });
  return NextResponse.redirect(new URL(`/settings/calendar?connect=${outcome}`, env.BASE_URL));
}
