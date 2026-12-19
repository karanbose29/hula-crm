// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(cleanup);

import { DealCard } from "./DealCard";
import { baseCard } from "./dealCardTestFixture";

describe("DealCard status badge", () => {
  const renderWithStatus = (status: "open" | "won" | "lost") =>
    render(
      <DealCard
        card={{ ...baseCard, status }}
        ownerName="A.K."
        personName={null}
        labels={[]}
        rottingDays={null}
        density="comfortable"
        currency="USD"
        now={new Date("2026-06-10T00:00:00Z")}
      />,
    );

  it("shows a Won badge on a won card", () => {
    renderWithStatus("won");
    expect(screen.getByText("Won")).toBeTruthy();
  });

  it("shows a Lost badge on a lost card", () => {
    renderWithStatus("lost");
    expect(screen.getByText("Lost")).toBeTruthy();
  });

  it("shows no status badge on an open card", () => {
    renderWithStatus("open");
    expect(screen.queryByText("Won")).toBeNull();
    expect(screen.queryByText("Lost")).toBeNull();
    expect(screen.queryByText("Open")).toBeNull();
  });
});

describe("DealCard", () => {
  it("renders the title with a draggable roledescription", () => {
    render(
      <DealCard
        card={baseCard}
        ownerName="A.K."
        personName="Jane Roe"
        labels={[]}
        rottingDays={null}
        density="comfortable"
        currency="USD"
        now={new Date("2026-06-10T00:00:00Z")}
      />,
    );
    const card = screen.getByRole("button", { name: /Acme renewal/ });
    expect(card.getAttribute("aria-roledescription")).toBe("draggable deal card");
  });

  it("shows a colored owner avatar with initials (Pipedrive parity, not muted gray)", () => {
    render(
      <DealCard
        card={baseCard}
        ownerName="Ada King"
        personName={null}
        labels={[]}
        rottingDays={null}
        density="comfortable"
        currency="USD"
        now={new Date("2026-06-10T00:00:00Z")}
      />,
    );
    const avatar = screen.getByRole("img", { name: "owner: Ada King" });
    expect(avatar.textContent).toBe("AK");
    expect(avatar.className).toMatch(/bg-\w+-100/);
    expect(avatar.className).not.toContain("bg-secondary");
  });

  it("renders the owner's uploaded photo instead of initials when ownerAvatarUrl is set", () => {
    render(
      <DealCard
        card={baseCard}
        ownerName="Ada King"
        ownerAvatarUrl="/api/users/u1/avatar?v=1"
        personName={null}
        labels={[]}
        rottingDays={null}
        density="comfortable"
        currency="USD"
        now={new Date("2026-06-10T00:00:00Z")}
      />,
    );
    const img = screen.getByRole("img", { name: "owner: Ada King" });
    expect(img.tagName).toBe("IMG");
    expect(img.getAttribute("src")).toBe("/api/users/u1/avatar?v=1");
    expect(img.textContent).toBe("");
  });

  it("applies a lifted shadow when elevated (drag overlay, Pipedrive)", () => {
    render(
      <DealCard
        card={baseCard}
        ownerName="A.K."
        personName={null}
        labels={[]}
        rottingDays={null}
        density="comfortable"
        currency="USD"
        now={new Date("2026-06-10T00:00:00Z")}
        elevated
      />,
    );
    const card = screen.getByRole("button", { name: /Acme renewal/ });
    expect(card.className).toContain("shadow-2xl");
  });

  it("calls onOpen when the card is clicked (opens the deal, Pipedrive parity)", () => {
    const onOpen = vi.fn();
    render(
      <DealCard
        card={baseCard}
        ownerName="A.K."
        personName={null}
        labels={[]}
        rottingDays={null}
        density="comfortable"
        currency="USD"
        now={new Date("2026-06-10T00:00:00Z")}
        onOpen={onOpen}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Acme renewal/ }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("leads with the deal title and shows only the contact, never the company", () => {
    render(
      <DealCard
        card={{ ...baseCard, orgName: "Acme Inc" }}
        ownerName="A.K."
        personName="Jane Roe"
        labels={[]}
        rottingDays={null}
        density="comfortable"
        currency="USD"
        now={new Date("2026-06-10T00:00:00Z")}
      />,
    );
    expect(screen.getByText("Acme renewal")).toBeTruthy();
    expect(screen.getByText("Jane Roe")).toBeTruthy();
    expect(screen.queryByText(/Acme Inc/)).toBeNull();
  });

  it("shows no company line when the deal has a company but no contact", () => {
    render(
      <DealCard
        card={{ ...baseCard, orgName: "Acme Inc" }}
        ownerName="A.K."
        personName={null}
        labels={[]}
        rottingDays={null}
        density="comfortable"
        currency="USD"
        now={new Date("2026-06-10T00:00:00Z")}
      />,
    );
    expect(screen.getByText("Acme renewal")).toBeTruthy();
    expect(screen.queryByText(/Acme Inc/)).toBeNull();
  });

  it("shows just the person in the description when there is no org", () => {
    render(
      <DealCard
        card={baseCard}
        ownerName="A.K."
        personName="Jane Roe"
        labels={[]}
        rottingDays={null}
        density="comfortable"
        currency="USD"
        now={new Date("2026-06-10T00:00:00Z")}
      />,
    );
    expect(screen.getByText("Acme renewal")).toBeTruthy();
    expect(screen.getByText("Jane Roe")).toBeTruthy();
  });

  it("renders value and label chip", () => {
    render(
      <DealCard
        card={baseCard}
        ownerName="A.K."
        personName="Jane Roe"
        labels={[{ name: "Hot", color: "#ef4444" }]}
        rottingDays={null}
        density="comfortable"
        currency="USD"
        now={new Date("2026-06-10T00:00:00Z")}
      />,
    );
    expect(screen.getByText("$25,000")).toBeTruthy();
    expect(screen.getByText("Hot")).toBeTruthy();
  });

  it("shows an idle note in words when idle past the threshold", () => {
    render(
      <DealCard
        card={baseCard}
        ownerName="A.K."
        personName={null}
        labels={[]}
        rottingDays={5}
        density="comfortable"
        currency="USD"
        now={new Date("2026-06-20T00:00:00Z")}
      />,
    );
    expect(screen.getByText("Idle 19d")).toBeTruthy();
    expect(screen.getByLabelText("Idle 19 days in this stage")).toBeTruthy();
  });

  it("keeps the contact name under the deal title in compact density", () => {
    render(
      <DealCard
        card={baseCard}
        ownerName="A.K."
        personName="Jane Roe"
        labels={[]}
        rottingDays={null}
        density="compact"
        currency="USD"
        now={new Date("2026-06-10T00:00:00Z")}
      />,
    );
    expect(screen.getByText("Acme renewal")).toBeTruthy();
    expect(screen.getByText("Jane Roe")).toBeTruthy();
  });
});
