// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DealCard } from "./DealCard";
import { baseCard } from "./dealCardTestFixture";
import type { BoardCard } from "./dealRepo";

afterEach(cleanup);

const NOW = new Date("2026-12-19T10:00:00Z");

function renderCard(card: Partial<BoardCard>) {
  return render(
    <DealCard
      card={{ ...baseCard, stageEnteredAt: NOW, ...card }}
      ownerName="A.K."
      personName="Jane Roe"
      labels={[]}
      rottingDays={null}
      density="comfortable"
      currency="USD"
      now={NOW}
    />,
  );
}

describe("DealCard next step line", () => {
  it("says there is no next step in words, not a colour alone", () => {
    renderCard({});
    const line = screen.getByTestId("deal-card-next-step");
    expect(line.textContent).toBe("No next step");
    expect(line.dataset.state).toBe("none");
  });

  it("puts the overdue word before the activity title", () => {
    renderCard({
      nextActivityAt: new Date("2026-12-17T09:00:00Z"),
      nextActivityTitle: "Send costing",
    });
    const line = screen.getByTestId("deal-card-next-step");
    expect(line.textContent).toBe("Overdue 2d · Send costing");
    expect(line.dataset.state).toBe("overdue");
  });

  it("shows the date and title of an upcoming step", () => {
    renderCard({
      nextActivityAt: new Date("2026-12-22T09:00:00Z"),
      nextActivityTitle: "Intro call",
    });
    expect(screen.getByTestId("deal-card-next-step").textContent).toBe("Tue 22 Dec · Intro call");
  });

  it("hides the next step line on closed deals", () => {
    renderCard({ status: "won" });
    expect(screen.queryByTestId("deal-card-next-step")).toBeNull();
  });
});

describe("DealCard alerts", () => {
  it("flags a deal with no value in words", () => {
    renderCard({ value: null });
    expect(screen.getByTestId("deal-card-no-value").textContent).toBe("No value");
  });

  it("raises no value alert when the deal has a value", () => {
    renderCard({});
    expect(screen.queryByTestId("deal-card-no-value")).toBeNull();
  });
});
