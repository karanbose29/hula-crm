import { describe, expect, it } from "vitest";
import { type MergeCandidate, planPersonMerges } from "./personMergePlan";

const at = (day: number) => new Date(Date.UTC(2026, 0, day));

function person(id: string, name: string, extra: Partial<MergeCandidate> = {}): MergeCandidate {
  return { id, name, emails: [], phones: [], orgId: null, weight: 0, createdAt: at(1), ...extra };
}

describe("planPersonMerges", () => {
  it("merges people with the same name when nothing conflicts", () => {
    const plan = planPersonMerges([
      person("a", "Jane Roe", { emails: ["jane@acme.example"], createdAt: at(3) }),
      person("b", "jane  roe", { createdAt: at(1) }),
      person("c", "Jane Roe Jane Roe", { emails: ["JANE@acme.example"], createdAt: at(2) }),
      person("d", "Sam Other"),
    ]);
    expect(plan.review).toEqual([]);
    expect(plan.merges).toHaveLength(1);
    const [m] = plan.merges;
    expect(m?.survivorId).toBe("c");
    expect([...(m?.mergedIds ?? [])].sort()).toEqual(["a", "b"]);
    expect(m?.name).toBe("Jane Roe");
  });

  it("keeps the record with the most deals and activities", () => {
    const plan = planPersonMerges([
      person("a", "Jane Roe", { emails: ["jane@acme.example"] }),
      person("b", "Jane Roe", { weight: 4 }),
    ]);
    expect(plan.merges[0]?.survivorId).toBe("b");
  });

  it("sends same-name people with different emails to review instead", () => {
    const plan = planPersonMerges([
      person("a", "Jane Roe", { emails: ["jane@acme.example"] }),
      person("b", "Jane Roe", { emails: ["jane@other.example"] }),
    ]);
    expect(plan.merges).toEqual([]);
    expect(plan.review).toEqual([["a", "b"]]);
  });

  it("sends same-name people at different companies or phones to review", () => {
    const orgs = planPersonMerges([
      person("a", "Jane Roe", { orgId: "o1" }),
      person("b", "Jane Roe", { orgId: "o2" }),
    ]);
    expect(orgs.review).toHaveLength(1);
    const phones = planPersonMerges([
      person("a", "Jane Roe", { phones: ["+44 20 7946 0000"] }),
      person("b", "Jane Roe", { phones: ["+1 212 555 0100"] }),
    ]);
    expect(phones.review).toHaveLength(1);
  });

  it("treats the same phone written differently as a match", () => {
    const plan = planPersonMerges([
      person("a", "Jane Roe", { phones: ["+44 20 7946 0000"] }),
      person("b", "Jane Roe", { phones: ["020 7946 0000"] }),
    ]);
    expect(plan.merges).toHaveLength(1);
  });

  it("sends one-word names to review, since they rarely identify one person", () => {
    const plan = planPersonMerges([person("a", "Sales"), person("b", "sales")]);
    expect(plan.merges).toEqual([]);
    expect(plan.review).toEqual([["a", "b"]]);
  });

  it("ignores blank names", () => {
    expect(planPersonMerges([person("a", " "), person("b", "")]).merges).toEqual([]);
  });

  it("merges every same-name group when review groups are included", () => {
    const plan = planPersonMerges(
      [
        person("a", "Jane Roe", { emails: ["jane@acme.example"], orgId: "o1" }),
        person("b", "Jane Roe", { emails: ["jane@other.example"], orgId: "o2", weight: 2 }),
        person("c", "Sales"),
        person("d", "sales"),
      ],
      { mergeReview: true },
    );
    expect(plan.review).toEqual([]);
    expect(plan.merges.map((m) => [m.survivorId, m.mergedIds])).toEqual([
      ["b", ["a"]],
      ["c", ["d"]],
    ]);
  });
});
