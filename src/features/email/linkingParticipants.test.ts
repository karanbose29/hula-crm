import { describe, expect, it } from "vitest";
import { persons } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import type { AuthUser } from "@/features/permissions/types";
import { resolveLink } from "./linking";

type Db = Parameters<Parameters<typeof withTestDb>[0]>[0];

const sig = new AbortController().signal;

function ownerAuth(id: string): AuthUser {
  return { id, type: "regular", isActive: true, groupIds: new Set<string>() };
}

async function seedPerson(
  db: Db,
  ownerId: string,
  primaryEmail: string | null,
  extraEmails: string[] = [],
): Promise<{ id: string }> {
  const [p] = await db
    .insert(persons)
    .values({
      name: "P",
      primaryEmail,
      emails: extraEmails.map((value, i) => ({ label: `email ${i + 2}`, value, primary: false })),
      ownerId,
      visibilityLevel: "all",
    })
    .returning({ id: persons.id });
  if (p === undefined) throw new Error("person seed failed");
  return p;
}

describe("resolveLink matches every contact address on the thread", () => {
  it("links a contact through a secondary email address, ignoring case", async () => {
    await withTestDb(async (db) => {
      const owner = await seedUser(db);
      const p = await seedPerson(db, owner.id, "jane@acme.com", ["Jane.Home@Mail.com"]);
      const out = await resolveLink(
        db,
        {
          owner: ownerAuth(owner.id),
          participants: ["jane.home@mail.com", `${owner.email}`],
          fromEmail: "jane.home@mail.com",
        },
        sig,
      );
      expect(out).toEqual({ kind: "linked", personId: p.id, dealId: null, dealCandidates: [] });
    });
  });

  it("links an email the mailbox owner sent to a contact through its recipient", async () => {
    await withTestDb(async (db) => {
      const owner = await seedUser(db);
      const p = await seedPerson(db, owner.id, "buyer@brand.com");
      const out = await resolveLink(
        db,
        {
          owner: ownerAuth(owner.id),
          participants: [`${owner.email}`, "buyer@brand.com"],
          fromEmail: `${owner.email}`,
        },
        sig,
      );
      expect(out).toEqual({ kind: "linked", personId: p.id, dealId: null, dealCandidates: [] });
    });
  });

  it("links a contact copied on an email from a sender who is not a contact", async () => {
    await withTestDb(async (db) => {
      const owner = await seedUser(db);
      const p = await seedPerson(db, owner.id, "buyer@brand.com");
      const out = await resolveLink(
        db,
        {
          owner: ownerAuth(owner.id),
          participants: ["agent@stranger.com", `${owner.email}`, "buyer@brand.com"],
          fromEmail: "agent@stranger.com",
        },
        sig,
      );
      expect(out).toEqual({ kind: "linked", personId: p.id, dealId: null, dealCandidates: [] });
    });
  });

  it("prefers the sender when both the sender and a recipient are contacts", async () => {
    await withTestDb(async (db) => {
      const owner = await seedUser(db);
      const sender = await seedPerson(db, owner.id, "sender@brand.com");
      await seedPerson(db, owner.id, "colleague@brand.com");
      const out = await resolveLink(
        db,
        {
          owner: ownerAuth(owner.id),
          participants: ["sender@brand.com", "colleague@brand.com"],
          fromEmail: "sender@brand.com",
        },
        sig,
      );
      expect(out).toEqual({
        kind: "linked",
        personId: sender.id,
        dealId: null,
        dealCandidates: [],
      });
    });
  });
});
