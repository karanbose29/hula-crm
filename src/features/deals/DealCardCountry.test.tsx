// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DealCard } from "./DealCard";
import { baseCard } from "./dealCardTestFixture";

afterEach(cleanup);

function renderCard(country: string | null, density: "comfortable" | "compact" = "comfortable") {
  return render(
    <DealCard
      card={{ ...baseCard, country }}
      ownerName="A.K."
      personName={null}
      orgName={null}
      labels={[]}
      rottingDays={null}
      density={density}
      currency="USD"
      now={new Date("2026-06-10T00:00:00Z")}
    />,
  );
}

describe("DealCard country", () => {
  it("shows the flag and the country name", () => {
    renderCard("New Zealand");
    const tag = screen.getByTestId("deal-card-country");
    expect(tag.textContent).toContain("🇳🇿");
    expect(tag.textContent).toContain("New Zealand");
  });

  it("shows a region with no flag as plain text", () => {
    renderCard("Europe");
    expect(screen.getByTestId("deal-card-country").textContent).toBe("Europe");
  });

  it("shows nothing when the deal has no country", () => {
    renderCard(null);
    expect(screen.queryByTestId("deal-card-country")).toBeNull();
  });

  it("still shows the flag on compact cards", () => {
    renderCard("UK", "compact");
    expect(screen.getByTestId("deal-card-country").textContent).toContain("🇬🇧");
  });
});
