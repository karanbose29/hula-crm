import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { VENDOR_SCOPE_TRPC_ROUTERS } from "@/constants/recordTypes";
import { runAsDbActor } from "@/db/actorPool";
import { viaClientFor } from "@/server/bindDbActor";
import type { AppContext } from "./context";

const t = initTRPC.context<AppContext>().create({ transformer: superjson });

export const router = t.router;

export function allowedForRecordScope(scope: string | undefined, path: string): boolean {
  if (scope !== "vendor") return true;
  const routerName = path.split(".")[0] ?? "";
  return VENDOR_SCOPE_TRPC_ROUTERS.has(routerName);
}

export const protectedProcedure = t.procedure.use(({ ctx, next, path }) => {
  if (ctx.actor === null || ctx.session === null) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "E_AUTH_003" });
  }
  if (!allowedForRecordScope(ctx.actor.recordScope, path)) {
    throw new TRPCError({ code: "NOT_FOUND" });
  }
  const { actor, session } = ctx;
  return runAsDbActor({ userId: actor.id, viaClientId: viaClientFor(actor.id) }, () =>
    next({ ctx: { ...ctx, actor, session } }),
  );
});
