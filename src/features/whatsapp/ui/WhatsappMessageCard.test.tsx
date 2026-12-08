// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { WhatsappTimelineMessage } from "@/types/whatsapp";
import { WHATSAPP_STRINGS } from "../strings";
import { WhatsappMessageCard } from "./WhatsappMessageCard";

afterEach(cleanup);

function msg(over: Partial<WhatsappTimelineMessage> = {}): WhatsappTimelineMessage {
  return {
    id: "w1",
    direction: "inbound",
    body: "Can you send samples?",
    mediaType: null,
    occurredAt: new Date("2026-12-01T10:00:00Z"),
    actorLabel: "WhatsApp inbound",
    pushName: "Buyer Name",
    sentVia: null,
    ...over,
  };
}

describe("WhatsappMessageCard", () => {
  it("shows an inbound message with the contact's WhatsApp name", () => {
    render(<WhatsappMessageCard message={msg()} />);
    expect(screen.getByText("Can you send samples?")).toBeInTheDocument();
    expect(screen.getByText(WHATSAPP_STRINGS.received("Buyer Name"))).toBeInTheDocument();
  });

  it("shows who sent an outbound message", () => {
    render(
      <WhatsappMessageCard
        message={msg({ direction: "outbound", actorLabel: "Sales Person", sentVia: "phone" })}
      />,
    );
    expect(screen.getByText(WHATSAPP_STRINGS.sent("Sales Person"))).toBeInTheDocument();
  });

  it("labels media without text", () => {
    render(<WhatsappMessageCard message={msg({ body: null, mediaType: "image" })} />);
    expect(screen.getByText(WHATSAPP_STRINGS.media("image"))).toBeInTheDocument();
  });
});
