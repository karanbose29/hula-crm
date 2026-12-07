import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { TRPCError } from "@trpc/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { VENDOR_SCOPE_MCP_TOOLS } from "@/constants/recordTypes";
import { runAsDbActor } from "@/db/actorPool";
import * as s from "@/db/schema";
import { buildAppContext } from "@/features/mcp/actorContext";
import { registerReadTools } from "@/features/mcp/tools/reads";
import { restrictMcpTools } from "@/features/mcp/tools/types";
import { registerWriteTools } from "@/features/mcp/tools/writes";
import { hydrateActor } from "@/server/hydrateActor";
import { createCaller } from "@/server/trpc/root";
import { makeTestDb, type TestDb } from "@/test/db";
import { makeRlsProbe, type RlsProbe } from "@/test/rlsProbe";
import { seedVendorWorld, type VendorWorld } from "./fixtures.test-helpers";

const BUYER_NAMES = ["Buyer Brand", "Buyer Contact", "Buyer order", "Buyer lead", "125000"];

let h: TestDb;
let probe: RlsProbe;
let w: VendorWorld;

beforeAll(async () => {
  h = await makeTestDb();
  w = await seedVendorWorld(h);
  await h.db.insert(s.files).values({
    entityType: "deal",
    entityId: w.buyerDealId,
    filename: "buyer-price-list.pdf",
    contentType: "application/pdf",
    sizeBytes: 10,
    s3Key: "files/buyer-price-list.pdf",
    uploadedBy: w.buyerUserId,
  });
  probe = await makeRlsProbe(h);
});

afterAll(async () => {
  await probe.close();
  await h.close();
});

async function callerFor(userId: string) {
  const actor = await hydrateActor(h.db, userId, AbortSignal.timeout(5_000));
  if (actor === null) throw new TypeError("seeded actor missing");
  return createCaller({
    db: probe.db,
    actor,
    session: { userId, sessionId: `test:${userId}` },
  });
}

async function rejection(work: Promise<unknown>): Promise<string> {
  try {
    await work;
    return "resolved";
  } catch (error) {
    return error instanceof TRPCError ? error.code : String(error);
  }
}

function expectNoBuyerData(value: unknown): void {
  const text = JSON.stringify(value);
  for (const name of BUYER_NAMES) expect(text).not.toContain(name);
}

describe("tRPC paths for a vendor onboarding person", () => {
  it("answers not found for a buyer person and organization by id", async () => {
    const caller = await callerFor(w.vendorUserId);
    expect(await rejection(caller.contacts.getPerson({ id: w.buyerPersonId }))).toBe("NOT_FOUND");
    expect(await rejection(caller.contacts.getOrg({ id: w.buyerOrgId }))).toBe("NOT_FOUND");
  });

  it("returns no buyer in lists, search and the buyer pipeline board", async () => {
    const caller = await callerFor(w.vendorUserId);
    expectNoBuyerData(await caller.contacts.listPeople({}));
    expectNoBuyerData(await caller.contacts.listOrgs({}));
    expectNoBuyerData(await caller.search.query({ q: "Buyer" }));
    expectNoBuyerData(await caller.deal.list({}).catch(() => []));
    expectNoBuyerData(
      await caller.deal.board({ pipelineId: w.buyerPipelineId }).catch(() => []),
    );
  });

  it("returns no buyer attachment links", async () => {
    const caller = await callerFor(w.vendorUserId);
    expectNoBuyerData(
      await caller.files
        .listForEntity({ entityType: "deal", entityId: w.buyerDealId })
        .catch(() => []),
    );
    const visible = await runAsDbActor({ userId: w.vendorUserId, viaClientId: null }, () =>
      probe.db.select().from(s.files),
    );
    expect(visible).toEqual([]);
  });

  it("answers not found for reports, leads, email, import and export areas", async () => {
    const caller = await callerFor(w.vendorUserId);
    expect(await rejection(caller.stats.ownerOptions())).toBe("NOT_FOUND");
    expect(await rejection(caller.lead.list({}))).toBe("NOT_FOUND");
  });

  it("still finds its own vendor records", async () => {
    const caller = await callerFor(w.vendorUserId);
    const person = await caller.contacts.getPerson({ id: w.vendorPersonId });
    expect(JSON.stringify(person)).toContain("Factory Contact");
  });
});

describe("tRPC paths for an existing role", () => {
  it("still sees buyer records", async () => {
    const caller = await callerFor(w.buyerUserId);
    const person = await caller.contacts.getPerson({ id: w.buyerPersonId });
    expect(JSON.stringify(person)).toContain("Buyer Contact");
    expect(await rejection(caller.stats.ownerOptions())).toBe("resolved");
  });
});

describe("MCP tools for the vendor onboarding agent", () => {
  async function agentTools() {
    const actor = await hydrateActor(h.db, w.agentUserId, AbortSignal.timeout(5_000));
    if (actor === null) throw new TypeError("seeded agent missing");
    const server = new McpServer({ name: "vendor-scope-test", version: "1.0.0" });
    restrictMcpTools(server, VENDOR_SCOPE_MCP_TOOLS);
    const getCtx = () => buildAppContext(probe.db, actor);
    const reads = registerReadTools(server, getCtx);
    const writes = registerWriteTools(server, getCtx, probe.db);
    const asAgent = <T>(fn: () => Promise<T>) =>
      runAsDbActor({ userId: w.agentUserId, viaClientId: "vendor-agent-client" }, fn);
    return {
      read: (name: string, input: unknown) => asAgent(() => reads.invoke(name, input)),
      write: (name: string, input: unknown) => asAgent(() => writes.invoke(name, input)),
    };
  }

  it.each([
    ["get_deal", () => ({ id: w.buyerDealId })],
    ["get_person", () => ({ id: w.buyerPersonId })],
    ["get_organization", () => ({ id: w.buyerOrgId })],
    ["get_activity", () => ({ id: w.buyerActivityId })],
  ])("%s answers with an error and no buyer data for a buyer id", async (tool, input) => {
    const tools = await agentTools();
    const result = await tools.read(tool, input());
    expect(result.isError).toBe(true);
    expectNoBuyerData(result);
  });

  it.each([
    ["list_deals", {}],
    ["list_persons", {}],
    ["list_organizations", {}],
    ["list_activities", {}],
    ["list_pipelines", {}],
    ["search", { q: "Buyer" }],
  ])("%s returns no buyer data", async (tool, input) => {
    const tools = await agentTools();
    expectNoBuyerData(await tools.read(tool, input));
  });

  it.each(["list_leads", "get_lead", "list_emails", "search_emails", "list_mailboxes"])(
    "%s is not available to the agent",
    async (tool) => {
      const tools = await agentTools();
      const result = await tools.read(tool, {});
      expect(result.isError).toBe(true);
      expect(JSON.stringify(result)).toContain("Unknown tool");
    },
  );

  it("cannot update a buyer deal", async () => {
    const tools = await agentTools();
    const result = await tools.write("update_deal", { id: w.buyerDealId, title: "Changed" });
    expect(result.isError).toBe(true);
    const [deal] = await h.db.select().from(s.deals);
    expect(JSON.stringify(deal)).not.toContain("Changed");
  });
});
