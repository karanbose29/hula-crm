import { WHATSAPP_PERSONAL_JID_SUFFIX } from "@/constants/whatsapp";

const E164 = /^\+[1-9][0-9]{6,14}$/;

export function jidToE164(jid: string): string | null {
  if (!jid.endsWith(WHATSAPP_PERSONAL_JID_SUFFIX)) return null;
  const user = jid.slice(0, -WHATSAPP_PERSONAL_JID_SUFFIX.length).split(":")[0] ?? "";
  const candidate = `+${user}`;
  return E164.test(candidate) ? candidate : null;
}
