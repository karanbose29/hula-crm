import { describe, expect, it } from "vitest";
import { resolveLidRemoteJidAlt } from "./resolveLidRemoteJidAlt";

const LID = "111222333@lid";
const PHONE = "447700900123@s.whatsapp.net";

function message(remoteJid: string, remoteJidAlt?: string) {
  return { key: { remoteJid, remoteJidAlt } };
}

describe("resolveLidRemoteJidAlt", () => {
  it("fills the phone number from a history contact that carries both ids", async () => {
    const messages = [message(LID)];
    await resolveLidRemoteJidAlt(messages, [{ id: LID, phoneNumber: PHONE }]);
    expect(messages[0]?.key.remoteJidAlt).toBe(PHONE);
    expect(messages[0]?.key.remoteJid).toBe(LID);
  });

  it("matches a hidden id that carries a device suffix", async () => {
    const messages = [message("111222333:7@lid")];
    await resolveLidRemoteJidAlt(messages, [{ id: "+447700900123@s.whatsapp.net", lid: LID }]);
    expect(messages[0]?.key.remoteJidAlt).toBe(PHONE);
  });

  it("asks the stored mapping only for hidden ids the contacts did not cover", async () => {
    const asked: string[][] = [];
    const messages = [message(LID), message("999@lid")];
    await resolveLidRemoteJidAlt(messages, [{ id: LID, phoneNumber: PHONE }], (lids) => {
      asked.push(lids);
      return Promise.resolve([{ lid: "999@lid", pn: "15550100@s.whatsapp.net" }]);
    });
    expect(asked).toEqual([["999@lid"]]);
    expect(messages[1]?.key.remoteJidAlt).toBe("15550100@s.whatsapp.net");
  });

  it("leaves messages alone when nothing is known or the lookup fails", async () => {
    const errors: unknown[] = [];
    const messages = [message(LID)];
    await resolveLidRemoteJidAlt(
      messages,
      [],
      () => Promise.reject(new Error("offline")),
      (e) => errors.push(e),
    );
    expect(messages[0]?.key.remoteJidAlt).toBeUndefined();
    expect(errors).toHaveLength(1);
  });

  it("never overwrites a phone number already present or touches phone chats", async () => {
    const messages = [message(LID, "15550199@s.whatsapp.net"), message(PHONE)];
    await resolveLidRemoteJidAlt(messages, [{ id: LID, phoneNumber: "15550100@s.whatsapp.net" }]);
    expect(messages[0]?.key.remoteJidAlt).toBe("15550199@s.whatsapp.net");
    expect(messages[1]?.key.remoteJidAlt).toBeUndefined();
  });

  it("ignores a contact whose entries point one phone at two hidden ids", async () => {
    const messages = [message(LID)];
    await resolveLidRemoteJidAlt(messages, [{ id: LID, lid: "444@lid", phoneNumber: PHONE }]);
    expect(messages[0]?.key.remoteJidAlt).toBeUndefined();
  });

  it("keeps the phone number when the message is sent as JSON, as history keys only print known fields", async () => {
    class WireKey {
      remoteJid = LID;
      id = "ABC";
      toJSON() {
        return { remoteJid: this.remoteJid, id: this.id };
      }
    }
    const messages: { key: object }[] = [{ key: new WireKey() }];
    await resolveLidRemoteJidAlt(messages, [{ id: LID, phoneNumber: PHONE }]);
    expect(JSON.parse(JSON.stringify(messages[0]))).toEqual({
      key: { remoteJid: LID, id: "ABC", remoteJidAlt: PHONE },
    });
  });
});

