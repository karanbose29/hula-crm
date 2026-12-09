import { and, asc, eq } from "drizzle-orm";
import type { PermissionFlagKey } from "@/constants/permissionFlags";
import { users } from "@/db/schema";
import type { ContactActor } from "@/features/contacts/personsRepo";
import type { DbOrTx } from "@/server/realtime/channelVersions";

export async function firstAdminActor(
  db: DbOrTx,
  signal: AbortSignal,
): Promise<ContactActor | null> {
  const [admin] = await db
    .select({ id: users.id, group: users.primaryVisibilityGroupId })
    .from(users)
    .where(and(eq(users.isAdmin, true), eq(users.isActive, true), eq(users.actorType, "human")))
    .orderBy(asc(users.createdAt))
    .limit(1);
  signal.throwIfAborted();
  if (admin === undefined) return null;
  return {
    id: admin.id,
    type: "admin",
    isActive: true,
    groupIds: new Set<string>(),
    primaryVisibilityGroupId: admin.group,
    flags: new Set<PermissionFlagKey>(),
  };
}
