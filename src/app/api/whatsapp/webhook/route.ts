import { type NextRequest, NextResponse } from "next/server";
import { env } from "@/config/env";
import { WHATSAPP_WEBHOOK_MAX_BYTES, WHATSAPP_WEBHOOK_TOKEN_HEADER } from "@/constants/whatsapp";
import { runAsDbActor } from "@/db/actorPool";
import { db } from "@/db/client";
import { handleWhatsappWebhook } from "@/features/whatsapp/webhook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SYSTEM = { userId: null, viaClientId: null };

export async function POST(req: NextRequest): Promise<Response> {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > WHATSAPP_WEBHOOK_MAX_BYTES) {
    return NextResponse.json({ error: "too large" }, { status: 413 });
  }
  const raw = await req.text();
  const result = await runAsDbActor(SYSTEM, () =>
    handleWhatsappWebhook(
      db,
      {
        expected: env.WHATSAPP_WEBHOOK_TOKEN,
        given: req.headers.get(WHATSAPP_WEBHOOK_TOKEN_HEADER),
        raw,
      },
      AbortSignal.timeout(60_000),
    ),
  );
  return NextResponse.json(result.body, { status: result.status });
}
