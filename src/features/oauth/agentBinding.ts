import { eq } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { users } from "@/db/schema/identity";
import { oauthClients } from "@/db/schema/oauth";
import { err, ok, type Result } from "@/types/result";

export interface TokenSubject {
  userId: string;
  approvedByUserId: string | null;
}

function forbidden(message: string): AppError {
  return new AppError(ERROR_IDS.OAUTH_AGENT_CONSENT_FORBIDDEN, message, {});
}

async function loadUser(db: Db, userId: string, signal: AbortSignal) {
  const [row] = await db
    .select({ isAdmin: users.isAdmin, isActive: users.isActive, actorType: users.actorType })
    .from(users)
    .where(eq(users.id, userId));
  signal.throwIfAborted();
  return row;
}

export async function resolveTokenSubject(
  db: Db,
  clientId: string,
  consentingUserId: string,
  signal: AbortSignal,
): Promise<Result<TokenSubject, AppError>> {
  signal.throwIfAborted();
  const [client] = await db
    .select({ agentUserId: oauthClients.agentUserId })
    .from(oauthClients)
    .where(eq(oauthClients.id, clientId));
  signal.throwIfAborted();
  if (client === undefined) {
    return err(new AppError(ERROR_IDS.OAUTH_INVALID_CLIENT, "client is not registered", {}));
  }
  if (client.agentUserId === null) return ok({ userId: consentingUserId, approvedByUserId: null });

  const approver = await loadUser(db, consentingUserId, signal);
  if (approver?.isAdmin !== true || !approver.isActive) {
    return err(forbidden("only an active admin can approve an agent client"));
  }
  const agent = await loadUser(db, client.agentUserId, signal);
  if (agent?.actorType !== "ai_agent" || !agent.isActive) {
    return err(forbidden("the client is not bound to an active AI agent"));
  }
  return ok({ userId: client.agentUserId, approvedByUserId: consentingUserId });
}
