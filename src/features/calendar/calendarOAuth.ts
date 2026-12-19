import { sql } from "drizzle-orm";
import { env } from "@/config/env";
import {
  CALENDAR_EVENTS_SCOPE,
  CALENDAR_OAUTH_CALLBACK_PATH,
  CALENDAR_OAUTH_SCOPES,
  GOOGLE_AUTHORIZE_URL,
} from "@/constants/calendar";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { encryptToken } from "@/features/email/crypto";
import type { GoogleIdentity, TokenInfo } from "@/features/email/oauth";
import { err, ok, type Result } from "@/types/result";

export interface CalendarOAuthDeps {
  exchangeCode: (code: string, signal: AbortSignal) => Promise<Result<TokenInfo, AppError>>;
  fetchIdentity: (
    accessToken: string,
    signal: AbortSignal,
  ) => Promise<Result<GoogleIdentity, AppError>>;
}

export function calendarRedirectUri(): string {
  return `${env.BASE_URL}${CALENDAR_OAUTH_CALLBACK_PATH}`;
}

export function buildCalendarAuthUrl(state: string): string {
  const p = new URLSearchParams({
    client_id: env.GOOGLE_OAUTH_CLIENT_ID,
    redirect_uri: calendarRedirectUri(),
    response_type: "code",
    access_type: "offline",
    prompt: "consent",
    hd: env.GOOGLE_WORKSPACE_DOMAIN,
    scope: CALENDAR_OAUTH_SCOPES.join(" "),
    state,
  });
  return `${GOOGLE_AUTHORIZE_URL}?${p.toString()}`;
}

const norm = (e: string): string => e.trim().toLowerCase();

function identityMatches(id: GoogleIdentity, userEmail: string): boolean {
  return (
    id.emailVerified && id.hd === env.GOOGLE_WORKSPACE_DOMAIN && norm(id.email) === norm(userEmail)
  );
}

export async function bindCalendarAccount(args: {
  db: Db;
  signal: AbortSignal;
  code: string;
  userId: string;
  userEmail: string;
  deps: CalendarOAuthDeps;
}): Promise<Result<{ accountId: string }, AppError>> {
  const tokens = await args.deps.exchangeCode(args.code, args.signal);
  args.signal.throwIfAborted();
  if (!tokens.ok) return tokens;
  const ident = await args.deps.fetchIdentity(tokens.value.accessToken, args.signal);
  args.signal.throwIfAborted();
  if (!ident.ok) return ident;
  if (!identityMatches(ident.value, args.userEmail)) {
    return err(
      new AppError(ERROR_IDS.CALENDAR_IDENTITY_MISMATCH, "calendar identity mismatch", {}),
    );
  }
  if (!tokens.value.scopes.includes(CALENDAR_EVENTS_SCOPE)) {
    return err(new AppError(ERROR_IDS.CALENDAR_SCOPE_MISSING, "calendar scope not granted", {}));
  }
  const res = await args.db.execute(sql`
    INSERT INTO calendar_accounts (user_id, email_address, refresh_token_enc, scopes, status)
    VALUES (${args.userId}, ${norm(ident.value.email)}, ${encryptToken(tokens.value.refreshToken)},
      ${JSON.stringify(tokens.value.scopes)}::jsonb, 'connected')
    ON CONFLICT (user_id) DO UPDATE SET
      email_address = EXCLUDED.email_address,
      refresh_token_enc = EXCLUDED.refresh_token_enc,
      scopes = EXCLUDED.scopes,
      status = 'connected',
      last_error_id = NULL,
      updated_at = now()
    RETURNING id
  `);
  args.signal.throwIfAborted();
  const row = res.rows[0] as { id: string } | undefined;
  if (row === undefined) {
    return err(
      new AppError(ERROR_IDS.DB_INSERT_FAILED, "calendar account upsert returned no row", {}),
    );
  }
  return ok({ accountId: row.id });
}
