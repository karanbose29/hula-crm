import { sql } from "drizzle-orm";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import type { MergeCandidate } from "./personMergePlan";

export interface NamedRow {
  id: string;
  name: string;
}

export interface DealTitleRow {
  id: string;
  title: string;
  personName: string | null;
  orgName: string | null;
  ownerName: string | null;
}

type RawCandidate = Omit<MergeCandidate, "createdAt"> & { createdAt: string | Date };

function rowsOf<T>(result: unknown): T[] {
  return (result as { rows: T[] }).rows;
}

function values(column: string) {
  return sql.raw(`coalesce((select array_agg(x->>'value') from jsonb_array_elements(
    case when jsonb_typeof(p.${column}) = 'array' then p.${column} else '[]'::jsonb end) x
    where coalesce(x->>'value', '') <> ''), '{}')`);
}

export async function loadMergeCandidates(
  db: DbOrTx,
  signal: AbortSignal,
): Promise<MergeCandidate[]> {
  const result = await db.execute(sql`
    SELECT p.id, p.name, p.org_id AS "orgId", p.created_at AS "createdAt",
      ${values("emails")} AS emails, ${values("phones")} AS phones,
      ((SELECT count(*) FROM deals d WHERE d.person_id = p.id AND d.deleted_at IS NULL)
       + (SELECT count(*) FROM activities a WHERE a.person_id = p.id AND a.deleted_at IS NULL))::int AS weight
    FROM persons p WHERE p.deleted_at IS NULL
  `);
  signal.throwIfAborted();
  return rowsOf<RawCandidate>(result).map((r) => ({ ...r, createdAt: new Date(r.createdAt) }));
}

export async function loadNames(
  db: DbOrTx,
  table: "persons" | "organizations",
  signal: AbortSignal,
): Promise<NamedRow[]> {
  const result = await db.execute(
    sql`SELECT id, name FROM ${sql.identifier(table)} WHERE deleted_at IS NULL`,
  );
  signal.throwIfAborted();
  return rowsOf<NamedRow>(result);
}

export async function loadDealTitles(db: DbOrTx, signal: AbortSignal): Promise<DealTitleRow[]> {
  const result = await db.execute(sql`
    SELECT d.id, d.title, pe.name AS "personName", o.name AS "orgName", u.name AS "ownerName"
    FROM deals d
    LEFT JOIN persons pe ON pe.id = d.person_id
    LEFT JOIN organizations o ON o.id = d.org_id
    LEFT JOIN users u ON u.id = d.owner_id
    WHERE d.deleted_at IS NULL
  `);
  signal.throwIfAborted();
  return rowsOf<DealTitleRow>(result);
}
