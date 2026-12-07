import { eq } from "drizzle-orm";
import * as s from "@/db/schema";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import type { TestDb } from "@/test/db";
import { seedVendorOnboarding } from "./seed";

export interface VendorWorld {
  vendorUserId: string;
  agentUserId: string;
  buyerUserId: string;
  salesAgentUserId: string;
  adminUserId: string;
  vendorPipelineId: string;
  vendorStageIds: Record<string, string>;
  buyerPipelineId: string;
  buyerStageId: string;
  buyerOrgId: string;
  buyerPersonId: string;
  buyerDealId: string;
  buyerActivityId: string;
  buyerNoteId: string;
  buyerLeadId: string;
  vendorOrgId: string;
  vendorPersonId: string;
  vendorDealId: string;
  vendorActivityId: string;
  vendorNoteId: string;
  unclassifiedOrgId: string;
}

function first<T>(rows: T[]): T {
  const [row] = rows;
  if (row === undefined) throw new TypeError("seed insert returned no row");
  return row;
}

export async function seedVendorWorld(h: TestDb): Promise<VendorWorld> {
  const db = h.db;
  const signal = AbortSignal.timeout(10_000);
  const seed = await seedVendorOnboarding(db, signal);
  const vendorUser = await seedUser(db, {
    email: "vendor.user@vendor.example.test",
    name: "Vendor Onboarding Person",
    permissionSetId: seed.permissionSetId,
  });
  const agentUser = await seedUser(db, {
    email: "agent-vendor@agents.example.test",
    name: "Vendor Agent",
    permissionSetId: seed.permissionSetId,
    actorType: "ai_agent",
    actorLabel: "agent-vendor-onboarding",
  });
  const buyerUser = await seedUser(db, { email: "sales@buyer.example.test", name: "Sales Person" });
  const salesAgent = await seedUser(db, {
    email: "agent-sales@agents.example.test",
    name: "Sales Agent",
    actorType: "ai_agent",
    actorLabel: "agent-sales",
  });
  const adminUser = await seedUser(db, {
    email: "admin@hula.example.test",
    name: "Admin",
    isAdmin: true,
  });
  const vendorStages = await db
    .select()
    .from(s.stages)
    .where(eq(s.stages.pipelineId, seed.pipelineId));
  const vendorStageIds: Record<string, string> = {};
  for (const stage of vendorStages) vendorStageIds[stage.name] = stage.id;

  const buyer = await seedPipelineWithStages(db, ["Qualified"]);
  const buyerStage = first(buyer.stages);
  const owner = { ownerId: buyerUser.id, visibilityLevel: "all" as const };

  const buyerOrg = first(
    await db
      .insert(s.organizations)
      .values({ name: "Buyer Brand", recordType: "buyer", ...owner })
      .returning(),
  );
  const buyerPerson = first(
    await db
      .insert(s.persons)
      .values({
        name: "Buyer Contact",
        recordType: "buyer",
        orgId: buyerOrg.id,
        primaryEmail: "buyer@brand.example.test",
        ...owner,
      })
      .returning(),
  );
  const buyerDeal = first(
    await db
      .insert(s.deals)
      .values({
        title: "Buyer order",
        value: "125000.00",
        pipelineId: buyer.pipeline.id,
        stageId: buyerStage.id,
        orgId: buyerOrg.id,
        personId: buyerPerson.id,
        ...owner,
      })
      .returning(),
  );
  const vendorOrg = first(
    await db
      .insert(s.organizations)
      .values({ name: "Factory One", recordType: "vendor", ...owner })
      .returning(),
  );
  const vendorPerson = first(
    await db
      .insert(s.persons)
      .values({
        name: "Factory Contact",
        recordType: "vendor",
        orgId: vendorOrg.id,
        primaryEmail: "owner@factory.example.test",
        ...owner,
      })
      .returning(),
  );
  const vendorDeal = first(
    await db
      .insert(s.deals)
      .values({
        title: "Factory One onboarding",
        pipelineId: seed.pipelineId,
        stageId: vendorStageIds.Invited ?? "",
        orgId: vendorOrg.id,
        personId: vendorPerson.id,
        ...owner,
      })
      .returning(),
  );
  const unclassifiedOrg = first(
    await db
      .insert(s.organizations)
      .values({ name: "Unknown Co", ...owner })
      .returning(),
  );
  const type = first(
    await db.insert(s.activityTypes).values({ key: "call-test", name: "Call" }).returning(),
  );
  const activity = (dealId: string) => ({
    typeId: type.id,
    subject: "Follow up",
    dealId,
    ownerId: buyerUser.id,
    assigneeId: buyerUser.id,
  });
  const buyerActivity = first(
    await db.insert(s.activities).values(activity(buyerDeal.id)).returning(),
  );
  const vendorActivity = first(
    await db.insert(s.activities).values(activity(vendorDeal.id)).returning(),
  );
  const note = (entityType: string, entityId: string) => ({
    entityType,
    entityId,
    body: "Synthetic note",
    authorId: buyerUser.id,
  });
  const buyerNote = first(await db.insert(s.notes).values(note("deal", buyerDeal.id)).returning());
  const vendorNote = first(
    await db.insert(s.notes).values(note("deal", vendorDeal.id)).returning(),
  );
  const buyerLead = first(
    await db
      .insert(s.leads)
      .values({ title: "Buyer lead", personId: buyerPerson.id, ...owner })
      .returning(),
  );

  return {
    vendorUserId: vendorUser.id,
    agentUserId: agentUser.id,
    buyerUserId: buyerUser.id,
    salesAgentUserId: salesAgent.id,
    adminUserId: adminUser.id,
    vendorPipelineId: seed.pipelineId,
    vendorStageIds,
    buyerPipelineId: buyer.pipeline.id,
    buyerStageId: buyerStage.id,
    buyerOrgId: buyerOrg.id,
    buyerPersonId: buyerPerson.id,
    buyerDealId: buyerDeal.id,
    buyerActivityId: buyerActivity.id,
    buyerNoteId: buyerNote.id,
    buyerLeadId: buyerLead.id,
    vendorOrgId: vendorOrg.id,
    vendorPersonId: vendorPerson.id,
    vendorDealId: vendorDeal.id,
    vendorActivityId: vendorActivity.id,
    vendorNoteId: vendorNote.id,
    unclassifiedOrgId: unclassifiedOrg.id,
  };
}
