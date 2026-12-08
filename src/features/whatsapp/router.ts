import { z } from "zod";
import { protectedProcedure, router } from "@/server/trpc/trpc";
import { listDealWhatsapp } from "./timelineReads";

export const whatsappRouter = router({
  dealMessages: protectedProcedure
    .input(z.object({ dealId: z.uuid() }))
    .query(({ ctx, input }) =>
      listDealWhatsapp(ctx.db, ctx.actor, input.dealId, AbortSignal.timeout(10_000)),
    ),
});
