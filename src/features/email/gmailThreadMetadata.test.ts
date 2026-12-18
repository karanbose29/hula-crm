import { expect, it } from "vitest";
import { toThreadMetadata } from "./gmailThreadMetadata";

it("reads the sender and every To and Cc address from thread headers", () => {
  const out = toThreadMetadata({
    id: "t1",
    messages: [
      {
        id: "m1",
        labelIds: ["SENT"],
        payload: {
          headers: [
            { name: "From", value: "Karan <karan@example.com>" },
            { name: "to", value: '"Buyer, Jane" <jane@brand.com>, ops@brand.com' },
            { name: "Cc", value: "agent@agency.com" },
          ],
        },
      },
      { id: "m2", labelIds: [] },
    ],
  });
  expect(out).toEqual({
    id: "t1",
    messages: [
      {
        id: "m1",
        labelIds: ["SENT"],
        fromEmail: "karan@example.com",
        participants: ["karan@example.com", "jane@brand.com", "ops@brand.com", "agent@agency.com"],
      },
      { id: "m2", labelIds: [], fromEmail: "", participants: [] },
    ],
  });
});
