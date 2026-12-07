import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { TRPCError } from "@trpc/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runAsDbActor } from "@/db/actorPool";
import { buildAppContext } from "@/features/mcp/actorContext";
import { registerReadTools } from "@/features/mcp/tools/reads";
import { hydrateActor } from "@/server/hydrateActor";
import { createCaller } from "@/server/trpc/root";
import { makeTestDb, type TestDb } from "@/test/db";
import { makeRlsProbe, type RlsProbe } from "@/test/rlsProbe";
import { seedVendorWorld, type VendorWorld } from "./fixtures.test-helpers";

const VENDOR_NAMES = ["Factory One", "Factory Contact", "Factory One onboarding", "Vendor onboarding"];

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

async function callerFor(userId: string) {
  const actor = await hydrateActor(h.db, userId, AbortSignal.timeout(5_000));
  if (actor === null) throw new TypeError("seeded actor missing");
  return createCaller({ db: probe.db, actor, session: { userId, sessionId: `test:${userId}` } });
}

async function rejection(work: Promise<unknown>): Promise<string> {
  try {
    await work;
    return "resolved";
  } catch (error) {
    return error instanceof TRPCError ? error.code : String(error);
  }
}

function expectNoVendorData(value: unknown): void {
  const text = JSON.stringify(value);
  for (const name of VENDOR_NAMES) expect(text).not.toContain(name);
}

describe("tRPC paths for a sales person", () => {
  it("answers not found for a vendor person and organization by id", async () => {
    const caller = await callerFor(w.buyerUserId);
    expect(await rejection(caller.contacts.getPerson({ id: w.vendorPersonId }))).toBe("NOT_FOUND");
    expect(await rejection(caller.contacts.getOrg({ id: w.vendorOrgId }))).toBe("NOT_FOUND");
  });

  it("returns no vendor in lists, search, pipelines and the vendor board", async () => {
    const caller = await callerFor(w.buyerUserId);
    expectNoVendorData(await caller.contacts.listPeople({}));
    expectNoVendorData(await caller.contacts.listOrgs({}));
    expectNoVendorData(await caller.search.query({ q: "Factory" }));
    expectNoVendorData(await caller.deal.list({}).catch(() => []));
    expectNoVendorData(await caller.pipeline.list().catch(() => []));
    expectNoVendorData(
      await caller.deal.board({ pipelineId: w.vendorPipelineId }).catch(() => []),
    );
  });

  it("keeps buyer records, leads and reports", async () => {
    const caller = await callerFor(w.buyerUserId);
    const person = await caller.contacts.getPerson({ id: w.buyerPersonId });
    expect(JSON.stringify(person)).toContain("Buyer Contact");
    expect(await rejection(caller.stats.ownerOptions())).toBe("resolved");
    expect(await rejection(caller.lead.list({}))).toBe("resolved");
  });
});

describe("MCP tools for the sales agent", () => {
  async function read(name: string, input: unknown) {
    const actor = await hydrateActor(h.db, w.salesAgentUserId, AbortSignal.timeout(5_000));
    if (actor === null) throw new TypeError("seeded agent missing");
    const server = new McpServer({ name: "sales-scope-test", version: "1.0.0" });
    const reads = registerReadTools(server, () => buildAppContext(probe.db, actor));
    return runAsDbActor({ userId: w.salesAgentUserId, viaClientId: "sales-agent-client" }, () =>
      reads.invoke(name, input),
    );
  }

  it.each([
    ["get_deal", () => ({ id: w.vendorDealId })],
    ["get_person", () => ({ id: w.vendorPersonId })],
    ["get_organization", () => ({ id: w.vendorOrgId })],
    ["get_activity", () => ({ id: w.vendorActivityId })],
  ])("%s answers with an error and no vendor data for a vendor id", async (tool, input) => {
    const result = await read(tool, input());
    expect(result.isError).toBe(true);
    expectNoVendorData(result);
  });

  it.each([
    ["list_deals", {}],
    ["list_persons", {}],
    ["list_organizations", {}],
    ["list_activities", {}],
    ["list_pipelines", {}],
    ["search", { q: "Factory" }],
  ])("%s returns no vendor data", async (tool, input) => {
    expectNoVendorData(await read(tool, input));
  });

  it("still reads a buyer deal", async () => {
    const result = await read("get_deal", { id: w.buyerDealId });
    expect(result.isError).not.toBe(true);
    expect(JSON.stringify(result)).toContain("Buyer order");
  });
});
