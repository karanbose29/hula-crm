import { jsonList, jsonRecord, parseTimestamp, splitList, textOrNull } from "./parseValues";
import type { PlanState } from "./planShared";
import {
  type CustomValues,
  type PlannedOrg,
  type PlannedPerson,
  type SideType,
  UNNAMED,
} from "./planTypes";
import type { Row } from "./readCanonical";

const E164 = /^\+[1-9][0-9]{6,14}$/;

function requireSide(state: PlanState, entity: "organization" | "person", cid: string): SideType {
  const side = state.side(entity, cid);
  if (side === null) {
    state.issue(`${entity} ${cid} has no record type`);
    return "unclassified";
  }
  return side;
}

export function planOrganizations(state: PlanState, rows: Row[]): PlannedOrg[] {
  const out: PlannedOrg[] = [];
  for (const r of rows) {
    const cid = r.canonical_id ?? "";
    const recordType = requireSide(state, "organization", cid);
    if (!state.isNew("organization", cid)) continue;
    const customFields: CustomValues = {};
    state.custom("organization", customFields, "Website", r.website);
    state.custom("organization", customFields, "Phone", r.phone);
    state.custom("organization", customFields, "Description", r.description);
    const country = textOrNull(r.country);
    const street = textOrNull(r.address);
    out.push({
      id: state.assign("organization", cid),
      cid,
      name: textOrNull(r.name) ?? UNNAMED.organization,
      domain: textOrNull(r.domain),
      address:
        country === null && street === null
          ? null
          : { ...(street === null ? {} : { street }), ...(country === null ? {} : { country }) },
      labels: splitList(r.labels, /[,;]/),
      recordType,
      ownerId: state.owner(r.owner_source),
      createdAt: parseTimestamp(r.created_at),
      customFields,
    });
  }
  return out;
}

function phonesOf(row: Row): Pick<PlannedPerson, "phones" | "phonesE164"> {
  const phones: PlannedPerson["phones"] = [];
  const phonesE164: PlannedPerson["phonesE164"] = [];
  for (const item of jsonList(row.phones)) {
    if (item === null || typeof item !== "object") continue;
    const rec = item as { source?: unknown; e164?: unknown };
    const e164 = typeof rec.e164 === "string" && E164.test(rec.e164) ? rec.e164 : null;
    const source = typeof rec.source === "string" ? rec.source.trim() : "";
    const value = e164 ?? source;
    if (value === "" || phones.some((p) => p.value === value)) continue;
    phones.push({ label: "work", value, ...(phones.length === 0 ? { primary: true } : {}) });
    if (e164 !== null && !phonesE164.some((p) => p.e164 === e164))
      phonesE164.push({ e164, sourceValue: source || e164 });
  }
  return { phones, phonesE164 };
}

export function planPersons(state: PlanState, rows: Row[]): PlannedPerson[] {
  const out: PlannedPerson[] = [];
  for (const r of rows) {
    const cid = r.canonical_id ?? "";
    const recordType = requireSide(state, "person", cid);
    if (!state.isNew("person", cid)) continue;
    const emails = jsonList(r.emails).filter(
      (e): e is string => typeof e === "string" && e.trim() !== "",
    );
    const customFields: CustomValues = {};
    state.custom("person", customFields, "Job title", r.title);
    state.custom("person", customFields, "LinkedIn", r.linkedin);
    state.custom("person", customFields, "Country", r.country);
    for (const [name, value] of Object.entries(jsonRecord(r.bigin_custom_fields))) {
      state.custom("person", customFields, name, value);
    }
    const orgId = state.link("organization", r.org_canonical_id);
    if (orgId === null && textOrNull(r.org_canonical_id) !== null)
      state.skip("personCompanyLinksMissing");
    out.push({
      id: state.assign("person", cid),
      cid,
      name: textOrNull(r.full_name) ?? UNNAMED.person,
      firstName: textOrNull(r.first_name),
      lastName: textOrNull(r.last_name),
      primaryEmail: textOrNull(r.primary_email),
      emails: emails.map((value, i) => ({
        label: "work",
        value: value.trim(),
        ...(i === 0 ? { primary: true } : {}),
      })),
      ...phonesOf(r),
      orgId,
      labels: splitList(r.review_flags, /\|/),
      recordType,
      ownerId: state.owner(r.owner_source),
      createdAt: parseTimestamp(r.created_at),
      customFields,
    });
  }
  return out;
}
