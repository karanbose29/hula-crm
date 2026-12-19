"use server";

import { after } from "next/server";
import { db } from "@/db/client";
import { guardCsrf } from "@/features/identity/actions/shared";
import { SIG } from "@/features/identity/actions/sig";
import { bindDbActor } from "@/server/bindDbActor";
import { createContext } from "@/server/trpc/context";
import { moveDeal } from "./dealActions";
import { moveDealToPipeline } from "./dealPipelineMove";
import { notifyOnDealMove } from "./notifyHelpers";
import type { DealMoveInput, DealPipelineMoveInput } from "./schemas";

export type MoveResult =
  | { ok: true; deal: { id: string; updatedAt: string } }
  | { ok: false; error: { id: string } };

export async function moveDealAction(
  input: DealMoveInput,
  csrfToken: string | null = null,
): Promise<MoveResult> {
  const csrfOk = await guardCsrf(csrfToken);
  if (!csrfOk.ok) return { ok: false, error: { id: "E_AUTH_CSRF" } };

  const { actor } = bindDbActor(await createContext());
  if (actor === null) return { ok: false, error: { id: "E_AUTH_003" } };

  const result = await moveDeal(db, actor, input, SIG());
  if (!result.ok) return { ok: false, error: { id: result.error.id } };

  const moved = result.value;
  after(async () => {
    try {
      await notifyOnDealMove(db, { deal: moved, actorId: actor.id, signal: SIG() });
    } catch (err: unknown) {
      console.warn("moveDealAction: notifyOnDealMove failed (deferred)", { err });
    }
  });

  return {
    ok: true,
    deal: { id: result.value.id, updatedAt: result.value.updatedAt.toISOString() },
  };
}

export async function movePipelineAction(
  input: DealPipelineMoveInput,
  csrfToken: string | null = null,
): Promise<MoveResult> {
  const csrfOk = await guardCsrf(csrfToken);
  if (!csrfOk.ok) return { ok: false, error: { id: "E_AUTH_CSRF" } };

  const { actor } = bindDbActor(await createContext());
  if (actor === null) return { ok: false, error: { id: "E_AUTH_003" } };

  const result = await moveDealToPipeline(db, actor, input, SIG());
  if (!result.ok) return { ok: false, error: { id: result.error.id } };

  const moved = result.value;
  after(async () => {
    try {
      await notifyOnDealMove(db, { deal: moved, actorId: actor.id, signal: SIG() });
    } catch (err: unknown) {
      console.warn("movePipelineAction: notifyOnDealMove failed (deferred)", { err });
    }
  });

  return { ok: true, deal: { id: moved.id, updatedAt: moved.updatedAt.toISOString() } };
}
