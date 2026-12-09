// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DealCard } from "./DealCard";
import { baseCard } from "./dealCardTestFixture";

afterEach(cleanup);

function renderCard(
  productTypes: unknown,
  density: "comfortable" | "compact" = "comfortable",
  productTypeExpected = true,
) {
  return render(
    <DealCard
      card={{ ...baseCard, value: "1200", country: "UK", productTypes, productTypeExpected }}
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

  it("flags a buyer deal that has no product type yet", () => {
    renderCard(null);
    expect(screen.queryByTestId("deal-card-product-type")).toBeNull();
    expect(screen.getByTestId("deal-card-product-type-missing").textContent).toBe(
      "⚠️Product type unknown",
    );
  });

  it("flags a buyer deal whose product type list is empty", () => {
    renderCard([]);
    expect(screen.getByTestId("deal-card-product-type-missing")).not.toBeNull();
  });

  it("does not flag deals in pipelines that need no product type", () => {
    renderCard(null, "comfortable", false);
    expect(screen.queryByTestId("deal-card-product-type-missing")).toBeNull();
  });

  it("does not flag a deal that has a product type", () => {
    renderCard(["knits"]);
    expect(screen.queryByTestId("deal-card-product-type-missing")).toBeNull();
  });

  it("shows Multiple and Not a product deal like any other type", () => {
    renderCard(["multiple"]);
    expect(screen.getByTestId("deal-card-product-type").textContent).toBe("🧩Multiple");
    cleanup();
    renderCard(["none"]);
    expect(screen.getByTestId("deal-card-product-type").textContent).toBe("🚫Not a product deal");
  });

  it("still shows product types on compact cards", () => {
    renderCard(["dresses"], "compact");
    expect(screen.getByTestId("deal-card-product-type").textContent).toContain("👗");
  });
});
