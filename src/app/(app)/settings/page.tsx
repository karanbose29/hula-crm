import { redirect } from "next/navigation";
import { PERMISSION_FLAGS } from "@/constants/permissionFlags";
import { bindDbActor } from "@/server/bindDbActor";
import { createContext } from "@/server/trpc/context";

export default async function SettingsIndex(): Promise<never> {
  const { actor } = bindDbActor(await createContext());
  const isAdmin =
    actor !== null && (actor.type === "admin" || actor.flags.has(PERMISSION_FLAGS.MANAGE));
  redirect(isAdmin ? "/settings/company" : "/settings/profile");
}
