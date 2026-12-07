import { slugify } from "@/features/custom-fields/defsRepo";
import type { CustomValues, EntityKey, PlanContext, PlanReport, SideType } from "./planTypes";

function customText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return value === null || value === undefined ? "" : JSON.stringify(value);
}

export class PlanState {
  readonly ids: Record<EntityKey, Map<string, string>>;
  readonly customNames: Record<"organization" | "person" | "deal", Set<string>> = {
    organization: new Set(),
    person: new Set(),
    deal: new Set(),
  };

  constructor(
    readonly ctx: PlanContext,
    readonly report: PlanReport,
    readonly sides: Map<string, SideType>,
  ) {
    this.ids = {
      organization: new Map(ctx.existing.organization),
      person: new Map(ctx.existing.person),
      deal: new Map(ctx.existing.deal),
      note: new Map(ctx.existing.note),
      activity: new Map(ctx.existing.activity),
      stage_history: new Map(ctx.existing.stage_history),
    };
  }

  isNew(entity: EntityKey, cid: string): boolean {
    return !this.ctx.existing[entity].has(cid);
  }

  assign(entity: EntityKey, cid: string): string {
    const id = this.ctx.newId();
    this.ids[entity].set(cid, id);
    return id;
  }

  link(entity: EntityKey, cid: string | undefined): string | null {
    const key = (cid ?? "").trim();
    return key === "" ? null : (this.ids[entity].get(key) ?? null);
  }

  owner(name: string | undefined): string {
    const key = (name ?? "").trim();
    if (key === "") return this.ctx.fallbackUserId;
    const id = this.ctx.ownerIds.get(key);
    if (id !== undefined) return id;
    this.report.unmappedOwners[key] = (this.report.unmappedOwners[key] ?? 0) + 1;
    return this.ctx.fallbackUserId;
  }

  side(entity: "organization" | "person" | "deal", cid: string): SideType | null {
    return this.sides.get(`${entity}:${cid}`) ?? null;
  }

  custom(
    target: "organization" | "person" | "deal",
    values: CustomValues,
    name: string,
    value: unknown,
  ): void {
    const text = customText(value);
    if (text === "") return;
    this.customNames[target].add(name);
    values[slugify(name)] = text;
  }

  skip(reason: string): void {
    this.report.skipped[reason] = (this.report.skipped[reason] ?? 0) + 1;
  }

  issue(message: string): void {
    if (this.report.issues.length < 50) this.report.issues.push(message);
    else this.skip("issuesNotListed");
  }
}
