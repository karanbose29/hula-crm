// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

afterEach(cleanup);

import { DealCard } from "./DealCard";

const baseCard = {
  id: "d1",
  title: "Acme renewal",
  value: "25000.00",
  stageId: "s1",
  boardPosition: "1",
  ownerId: "u1",
  personId: "p1",
  orgId: "o1",
  nextActivityAt: null,
  lastActivityAt: null,
  stageEnteredAt: new Date("2026-06-01T00:00:00Z"),
  updatedAt: new Date("2026-06-01T00:00:00Z"),
};

const now = new Date("2026-06-20T00:00:00Z");

function renderAt(enteredAt: string) {
  return render(
    <DealCard
      card={{ ...baseCard, stageEnteredAt: new Date(enteredAt) }}
      ownerName="A.K."
      personName={null}
      labels={[]}
      rottingDays={6}
      density="comfortable"
      currency="USD"
      now={now}
    />,
  );
}

describe("DealCard idle note", () => {
  it("names the idle days in words once the deal passes its stage limit", () => {
    renderAt("2026-06-13T00:00:00Z");
    expect(screen.getByText("Idle 7d")).not.toBeNull();
    expect(screen.getByLabelText("Idle 7 days in this stage")).not.toBeNull();
  });

  it("never tints the whole card, however long the deal has sat", () => {
    renderAt("2026-05-01T00:00:00Z");
    const card = screen.getByRole("button", { name: /Acme renewal/ });
    expect(card.className).not.toMatch(/bg-red-\d/);
    expect(card.className).not.toContain("border-l-4");
  });

  it("never marks a closed deal idle, however long it has sat in its last stage", () => {
    for (const status of ["won", "lost"] as const) {
      const { unmount } = render(
        <DealCard
          card={{ ...baseCard, status, stageEnteredAt: new Date("2026-01-01T00:00:00Z") }}
          ownerName="A.K."
          personName={null}
          labels={[]}
          rottingDays={6}
          density="comfortable"
          currency="USD"
          now={now}
        />,
      );
      expect(screen.queryByText(/^Idle/), status).toBeNull();
      unmount();
    }
  });

  it("shows no idle note at or below the stage limit", () => {
    renderAt("2026-06-14T00:00:00Z");
    expect(screen.queryByText(/^Idle/)).toBeNull();
  });
});
