import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { runAsDbActor } from "@/db/actorPool";
import { viaClientFor } from "@/server/bindDbActor";
import type { AppContext } from "./context";

const t = initTRPC.context<AppContext>().create({ transformer: superjson });

export const router = t.router;

export const protectedProcedure = t.procedure.use(({ ctx, next }) => {
  if (ctx.actor === null || ctx.session === null) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "E_AUTH_003" });
  }
  const actor = ctx.actor;
  return runAsDbActor({ userId: actor.id, viaClientId: viaClientFor(actor.id) }, () =>
    next({ ctx: { ...ctx, actor, session: ctx.session } }),
  );
});
