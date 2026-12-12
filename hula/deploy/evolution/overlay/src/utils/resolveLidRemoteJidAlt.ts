export interface HistoryKey {
  remoteJid?: string | null;
  remoteJidAlt?: string | null;
}

export interface HistoryMessage {
  key?: HistoryKey | null;
}

export interface HistoryContact {
  id?: string | null;
  lid?: string | null;
  phoneNumber?: string | null;
}

export interface LidPnPair {
  lid?: string | null;
  pn?: string | null;
}

export type LidToPnLookup = (lids: string[]) => Promise<LidPnPair[] | null | undefined>;

const LID_SERVER = "lid";
const PHONE_SERVERS = new Set(["s.whatsapp.net", "c.us"]);
const PHONE_SERVER = "s.whatsapp.net";

function split(jid: string | null | undefined): { user: string; server: string } | null {
  if (jid === null || jid === undefined) return null;
  const at = jid.lastIndexOf("@");
  if (at <= 0) return null;
  const user = jid.slice(0, at).split(":")[0] ?? "";
  return user === "" ? null : { user, server: jid.slice(at + 1) };
}

function lidOf(jid: string | null | undefined): string | null {
  const parts = split(jid);
  return parts !== null && parts.server === LID_SERVER ? `${parts.user}@${LID_SERVER}` : null;
}

function phoneOf(jid: string | null | undefined): string | null {
  const parts = split(jid);
  if (parts === null || !PHONE_SERVERS.has(parts.server)) return null;
  const digits = parts.user.replace(/\D/g, "");
  return digits === "" ? null : `${digits}@${PHONE_SERVER}`;
}

function pairsFromContacts(contacts: HistoryContact[]): Map<string, string> {
  const pairs = new Map<string, string>();
  for (const contact of contacts) {
    const lids = new Set(
      [contact.lid, contact.id].map(lidOf).filter((lid): lid is string => lid !== null),
    );
    const phone = phoneOf(contact.phoneNumber) ?? phoneOf(contact.id);
    const [lid] = [...lids];
    if (lids.size === 1 && lid !== undefined && phone !== null) pairs.set(lid, phone);
  }
  return pairs;
}

async function addLookedUp(
  pairs: Map<string, string>,
  lids: string[],
  lookup: LidToPnLookup,
  onLookupError?: (error: unknown) => void,
): Promise<void> {
  try {
    for (const { lid, pn } of (await lookup(lids)) ?? []) {
      const key = lidOf(lid);
      const phone = phoneOf(pn);
      if (key !== null && phone !== null) pairs.set(key, phone);
    }
  } catch (error) {
    onLookupError?.(error);
  }
}

export async function resolveLidRemoteJidAlt(
  messages: HistoryMessage[],
  contacts: HistoryContact[],
  lookup?: LidToPnLookup,
  onLookupError?: (error: unknown) => void,
): Promise<void> {
  const pending = messages.filter(
    (m): m is { key: HistoryKey } =>
      m.key != null && lidOf(m.key.remoteJid) !== null && phoneOf(m.key.remoteJidAlt) === null,
  );
  if (pending.length === 0) return;
  const pairs = pairsFromContacts(contacts);
  const unknown = [...new Set(pending.map((m) => lidOf(m.key.remoteJid) ?? ""))].filter(
    (lid) => lid !== "" && !pairs.has(lid),
  );
  if (unknown.length > 0 && lookup !== undefined) {
    await addLookedUp(pairs, unknown, lookup, onLookupError);
  }
  for (const m of pending) {
    const phone = pairs.get(lidOf(m.key.remoteJid) ?? "");
    if (phone !== undefined) m.key = { ...m.key, remoteJidAlt: phone };
  }
}
