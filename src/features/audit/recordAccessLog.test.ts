import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { runAsDbActor } from "@/db/actorPool";
import { recordAccessLog } from "@/db/schema";
import {
  seedVendorWorld,
  type VendorWorld,
} from "@/features/vendor-onboarding/fixtures.test-helpers";
import { makeTestDb, type TestDb } from "@/test/db";
import { makeRlsProbe, type RlsProbe } from "@/test/rlsProbe";
import { logVendorRecordView } from "./recordAccessLog";

let h: TestDb;
let probe: RlsProbe;
let w: VendorWorld;

beforeAll(async () => {
  h = await makeTestDb();
  w = await seedVendorWorld(h);
  probe = await makeRlsProbe(h);
});

afterAll(async () => {
  await probe.close();
  await h.close();
});

it("logs who viewed a vendor deal, including the agent and its client, with ids only", async () => {
  await runAsDbActor({ userId: w.agentUserId, viaClientId: "vendor-agent-client" }, () =>
    logVendorRecordView(probe.db, "deal", w.vendorDealId, AbortSignal.timeout(5_000)),
  );
  const rows = await h.db
    .select()
    .from(recordAccessLog)
    .where(eq(recordAccessLog.entityId, w.vendorDealId));
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    entityType: "deal",
    action: "view",
    actorType: "ai_agent",
    actorId: w.agentUserId,
    actorLabel: "agent-vendor-onboarding",
    viaClientId: "vendor-agent-client",
  });
  expect(Object.keys(rows[0]!).sort()).toEqual(
    [
      "action",
      "actorId",
      "actorLabel",
      "actorType",
      "createdAt",
      "entityId",
      "entityType",
      "id",
      "resultCount",
      "viaClientId",
    ].sort(),
  );
});

it("does not log views of buyer records", async () => {
  await runAsDbActor({ userId: w.buyerUserId, viaClientId: null }, () =>
    logVendorRecordView(probe.db, "deal", w.buyerDealId, AbortSignal.timeout(5_000)),
  );
  const rows = await h.db
    .select()
    .from(recordAccessLog)
    .where(eq(recordAccessLog.entityId, w.buyerDealId));
  expect(rows).toEqual([]);
});

it("hides the access log from vendor scope users", async () => {
  const rows = await runAsDbActor({ userId: w.vendorUserId, viaClientId: null }, () =>
    probe.db.select().from(recordAccessLog),
  );
  expect(rows).toEqual([]);
});
