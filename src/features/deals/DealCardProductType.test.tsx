// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DealCard } from "./DealCard";
import { baseCard } from "./dealCardTestFixture";

afterEach(cleanup);

function renderCard(productTypes: unknown, density: "comfortable" | "compact" = "comfortable") {
  return render(
    <DealCard
      card={{ ...baseCard, value: "1200", country: "UK", productTypes }}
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

describe("DealCard product type", () => {
  it("shows one product type's icon and name next to the amount and flag", () => {
    renderCard(["uniforms"]);
    const tags = screen.getAllByTestId("deal-card-product-type").map((t) => t.textContent);
    expect(tags).toEqual(["🦺Uniforms"]);
    expect(screen.getByTestId("deal-card-country").textContent).toContain("🇬🇧");
  });

  it("shows only the first product type and counts the rest", () => {
    renderCard(["dresses", "tshirts", "caps"]);
    const tags = screen.getAllByTestId("deal-card-product-type").map((t) => t.textContent);
    expect(tags).toEqual(["👕T-shirts"]);
    expect(screen.getByTestId("deal-card-product-type-more").textContent).toBe("+2");
  });

  it("shows nothing when the deal has no product type", () => {
    renderCard(null);
    expect(screen.queryByTestId("deal-card-product-type")).toBeNull();
  });

  it("still shows product types on compact cards", () => {
    renderCard(["dresses"], "compact");
    expect(screen.getByTestId("deal-card-product-type").textContent).toContain("👗");
  });
});
