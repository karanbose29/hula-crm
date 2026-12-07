import { currentDbActor, enterDbActor } from "@/db/actorPool";

export function viaClientFor(userId: string): string | null {
  const current = currentDbActor();
  return current.userId === userId ? current.viaClientId : null;
}

export function bindDbActor<T extends { actor: { id: string } | null }>(ctx: T): T {
  const userId = ctx.actor?.id ?? null;
  enterDbActor({ userId, viaClientId: userId === null ? null : viaClientFor(userId) });
  return ctx;
}
