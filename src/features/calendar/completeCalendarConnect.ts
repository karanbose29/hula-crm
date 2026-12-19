import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { stateMatches } from "@/features/email/oauth";
import { bindCalendarAccount, type CalendarOAuthDeps } from "./calendarOAuth";

const callbackQuery = z.object({ code: z.string().min(1), state: z.string().min(1) });

export type ConnectOutcome = "ok" | "error";

export async function completeCalendarConnect(args: {
  db: Db;
  signal: AbortSignal;
  userId: string;
  query: Record<string, string>;
  stateCookie: string | undefined;
  deps: CalendarOAuthDeps;
  enqueueSync: () => Promise<void>;
}): Promise<ConnectOutcome> {
  const parsed = callbackQuery.safeParse(args.query);
  if (!parsed.success) return "error";
  if (!stateMatches(parsed.data.state, args.stateCookie)) return "error";
  const user = await args.db.execute(sql`SELECT email FROM users WHERE id = ${args.userId}`);
  args.signal.throwIfAborted();
  const row = user.rows[0] as { email: string } | undefined;
  if (row === undefined) return "error";
  const bound = await bindCalendarAccount({
    db: args.db,
    signal: args.signal,
    code: parsed.data.code,
    userId: args.userId,
    userEmail: row.email,
    deps: args.deps,
  });
  if (!bound.ok) return "error";
  try {
    await args.enqueueSync();
  } catch (e) {
    args.signal.throwIfAborted();
    console.error(
      "[calendar/connect] first sync not queued:",
      e instanceof Error ? e.name : "unknown",
    );
  }
  return "ok";
}
