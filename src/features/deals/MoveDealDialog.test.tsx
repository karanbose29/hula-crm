// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MoveDealDialog } from "./MoveDealDialog";

afterEach(cleanup);

const PIPELINES = [
  {
    id: "p1",
    name: "Buyer deals",
    stages: [
      { id: "s1", name: "Enquiry" },
      { id: "s2", name: "Sampling" },
      { id: "s3", name: "Negotiation" },
    ],
  },
  {
    id: "p2",
    name: "Repeat orders",
    stages: [
      { id: "r1", name: "Reorder request" },
      { id: "r2", name: "Costing" },
    ],
  },
];

function setup() {
  const onPick = vi.fn();
  render(
    <MoveDealDialog
      dealTitle="Northfold overshirts"
      currentPipelineId="p1"
      currentStageId="s2"
      pipelines={PIPELINES}
      onPick={onPick}
      onClose={vi.fn()}
    />,
  );
  return onPick;
}

describe("MoveDealDialog", () => {
  it("shows the current pipeline first and other pipelines below, each as an ordered stage line", () => {
    setup();
    const groups = screen.getAllByRole("group");
    expect(groups.map((g) => g.getAttribute("aria-label"))).toEqual([
      "Buyer deals, current pipeline",
      "Repeat orders",
    ]);
    expect(
      within(groups[1] as HTMLElement)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Reorder request", "Costing"]);
  });

  it("marks the stage the deal is in and does not offer it as a move", () => {
    setup();
    const current = screen.getByRole("button", { name: "Sampling, stage 2 of 3, current stage" });
    expect(current.getAttribute("aria-current")).toBe("step");
    expect((current as HTMLButtonElement).disabled).toBe(true);
  });

  it("moves within the current pipeline", () => {
    const onPick = setup();
    fireEvent.click(screen.getByRole("button", { name: "Negotiation, stage 3 of 3" }));
    expect(onPick).toHaveBeenCalledWith("p1", "s3");
  });

  it("moves to a stage in another pipeline", () => {
    const onPick = setup();
    fireEvent.click(screen.getByRole("button", { name: "Costing, stage 2 of 2" }));
    expect(onPick).toHaveBeenCalledWith("p2", "r2");
  });
});
