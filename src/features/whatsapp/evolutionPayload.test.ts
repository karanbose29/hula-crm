import { describe, expect, it } from "vitest";
import { parseEvolutionWebhook } from "./evolutionPayload";

const KEY = { remoteJid: "15551230000@s.whatsapp.net", fromMe: false, id: "MSG1" };

function upsert(data: unknown, event = "messages.upsert") {
  return { event, instance: "hula", data };
}

describe("parseEvolutionWebhook", () => {
  it("reads a text message from messages.upsert", () => {
    const r = parseEvolutionWebhook(
      upsert({
        key: KEY,
        pushName: "Test Buyer",
        message: { conversation: "Hello" },
        messageType: "conversation",
        messageTimestamp: 1796000000,
        source: "android",
      }),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.messages).toHaveLength(1);
    expect(r.value.messages[0]).toMatchObject({
      instance: "hula",
      externalId: "MSG1",
      fromMe: false,
      jid: "15551230000@s.whatsapp.net",
      e164: "+15551230000",
      pushName: "Test Buyer",
      body: "Hello",
      mediaType: null,
      source: "android",
    });
    expect(r.value.messages[0]?.occurredAt.toISOString()).toBe(
      new Date(1796000000 * 1000).toISOString(),
    );
    expect(r.value.messages[0]?.rawSha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("accepts the upper-case event name", () => {
    const r = parseEvolutionWebhook(
      upsert({ key: KEY, message: { conversation: "Hi" }, messageTimestamp: 1 }, "MESSAGES_UPSERT"),
    );
    expect(r.ok && r.value.messages.length).toBe(1);
  });

  it("reads captions and media types", () => {
    const r = parseEvolutionWebhook(
      upsert({
        key: KEY,
        message: { imageMessage: { caption: "Swatch" } },
        messageType: "imageMessage",
        messageTimestamp: 1,
      }),
    );
    expect(r.ok && r.value.messages[0]).toMatchObject({ body: "Swatch", mediaType: "image" });
  });

  it("reads extended text", () => {
    const r = parseEvolutionWebhook(
      upsert({
        key: KEY,
        message: { extendedTextMessage: { text: "Long reply" } },
        messageTimestamp: 1,
      }),
    );
    expect(r.ok && r.value.messages[0]?.body).toBe("Long reply");
  });

  it("uses the alternate phone id when the chat id is hidden", () => {
    const r = parseEvolutionWebhook(
      upsert({
        key: {
          ...KEY,
          remoteJid: "98765432101234@lid",
          remoteJidAlt: "15551239999@s.whatsapp.net",
        },
        message: { conversation: "Hi" },
        messageTimestamp: 1,
      }),
    );
    expect(r.ok && r.value.messages[0]?.e164).toBe("+15551239999");
  });

  it("skips groups, reactions and protocol messages", () => {
    const group = upsert({
      key: { ...KEY, remoteJid: "120363000000000000@g.us" },
      message: { conversation: "Hi all" },
      messageTimestamp: 1,
    });
    const reaction = upsert({
      key: KEY,
      message: { reactionMessage: { text: "+1" } },
      messageType: "reactionMessage",
      messageTimestamp: 1,
    });
    const protocol = upsert({
      key: KEY,
      message: { protocolMessage: {} },
      messageType: "protocolMessage",
      messageTimestamp: 1,
    });
    for (const p of [group, reaction, protocol]) {
      const r = parseEvolutionWebhook(p);
      expect(r.ok && r.value.messages).toEqual([]);
    }
  });

  it("reads history from messages.set in either shape", () => {
    const msg = { key: KEY, message: { conversation: "Old" }, messageTimestamp: 1 };
    const asArray = parseEvolutionWebhook(
      upsert([msg, { ...msg, key: { ...KEY, id: "MSG2" } }], "messages.set"),
    );
    const asObject = parseEvolutionWebhook(upsert({ messages: [msg] }, "messages.set"));
    expect(asArray.ok && asArray.value.messages.map((m) => m.externalId)).toEqual(["MSG1", "MSG2"]);
    expect(asObject.ok && asObject.value.messages.length).toBe(1);
  });

  it("skips single malformed history items but keeps the rest", () => {
    const good = { key: KEY, message: { conversation: "Old" }, messageTimestamp: 1 };
    const r = parseEvolutionWebhook(upsert([{ nonsense: true }, good], "messages.set"));
    expect(r.ok && r.value.messages.length).toBe(1);
  });

  it("reads a timestamp sent as a long", () => {
    const r = parseEvolutionWebhook(
      upsert({
        key: KEY,
        message: { conversation: "Hi" },
        messageTimestamp: { low: 1796000000, high: 0 },
      }),
    );
    expect(r.ok && r.value.messages[0]?.occurredAt.getTime()).toBe(1796000000 * 1000);
  });

  it("ignores events it does not handle", () => {
    const r = parseEvolutionWebhook(upsert({ state: "open" }, "connection.update"));
    expect(r.ok && r.value.messages).toEqual([]);
  });

  it("rejects a body that is not an Evolution webhook", () => {
    expect(parseEvolutionWebhook({ hello: "world" }).ok).toBe(false);
    expect(parseEvolutionWebhook(null).ok).toBe(false);
  });

  it("counts why each skipped message was dropped, without keeping it", () => {
    const base = { message: { conversation: "Hi" }, messageTimestamp: 1 };
    const r = parseEvolutionWebhook(
      upsert(
        [
          { ...base, key: { ...KEY, remoteJid: "120363000000000000@g.us" } },
          { ...base, key: { ...KEY, remoteJid: "status@broadcast" } },
          { ...base, key: { ...KEY, remoteJid: "98765432101234@lid" } },
          { ...base, key: { ...KEY, remoteJid: "0123@s.whatsapp.net" } },
          { ...base, key: KEY, messageType: "reactionMessage" },
          { nonsense: true },
          { ...base, key: KEY },
        ],
        "messages.set",
      ),
    );
    expect(r.ok && r.value.messages.length).toBe(1);
    expect(r.ok && r.value.dropped).toEqual({
      group: 1,
      broadcast: 1,
      hiddenId: 1,
      invalidNumber: 1,
      ignoredType: 1,
      malformed: 1,
    });
  });
});
