"use server";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { env } from "@/config/env";
import { CALENDAR_OAUTH_STATE_COOKIE } from "@/constants/calendar";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { db } from "@/db/client";
import { guardCsrf } from "@/features/identity/actions/shared";
import { SIG } from "@/features/identity/actions/sig";
import { bindDbActor } from "@/server/bindDbActor";
import { createContext } from "@/server/trpc/context";
import { type ActionResult, clientErr } from "@/types/actionResult";
import { ok } from "@/types/result";
import { disconnectCalendar } from "./calendarConnection";
import { buildCalendarAuthUrl } from "./calendarOAuth";

const STATE_MAX_AGE_SECONDS = 600;

export async function connectCalendarStart(): Promise<ActionResult<{ url: string }>> {
  const ctx = bindDbActor(await createContext());
  if (ctx.session === null) {
    return clientErr(new AppError(ERROR_IDS.AUTH_LOGIN_REJECTED, "no session", {}));
  }
  if (!env.googleConfigured) {
    return clientErr(new AppError(ERROR_IDS.CALENDAR_NOT_CONFIGURED, "google not configured", {}));
  }
  const state = randomUUID();
  const jar = await cookies();
  jar.set(CALENDAR_OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: STATE_MAX_AGE_SECONDS,
  });
  return ok({ url: buildCalendarAuthUrl(state) });
}

export async function disconnectCalendarAction(
  csrfToken: string | null,
): Promise<ActionResult<{ disconnected: true }>> {
  const csrf = await guardCsrf(csrfToken);
  if (!csrf.ok) return clientErr(new AppError("E_PERM_001", "csrf check failed", {}));
  const ctx = bindDbActor(await createContext());
  if (ctx.actor === null) return clientErr(new AppError("E_PERM_001", "unauthenticated", {}));
  await disconnectCalendar(db, ctx.actor.id, SIG());
  return ok({ disconnected: true });
}
