// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BoardCard } from "./dealRepo";
import { PhoneNextSteps } from "./PhoneNextSteps";

vi.mock("@/features/activities/actions");
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));

afterEach(cleanup);

const NOW = new Date("2026-12-19T10:00:00Z");
const base = {
  value: null,
  stageId: "s1",
  boardPosition: "1",
  ownerId: "u",
  personId: null,
  orgId: null,
  lastActivityAt: null,
  stageEnteredAt: NOW,
  updatedAt: NOW,
};
const CARDS: BoardCard[] = [
  {
    ...base,
    id: "d1",
    title: "Northfold overshirts",
    personName: "Sam Ortiz",
    nextActivityAt: new Date("2026-12-17T09:00:00Z"),
    nextActivityTitle: "Send costing",
    nextActivityId: "a1",
  },
  { ...base, id: "d2", title: "Marlowe fleece", nextActivityAt: null },
  {
    ...base,
    id: "d3",
    title: "Harlow hoodies",
    nextActivityAt: new Date("2026-12-23T09:00:00Z"),
    nextActivityId: "a3",
  },
];

function setup(onChanged = vi.fn()) {
  render(
    <PhoneNextSteps
      cards={CARDS}
      stageNameById={new Map([["s1", "Sampling"]])}
      now={NOW}
      stepTypeId="t1"
      onChanged={onChanged}
    />,
  );
  return onChanged;
}

describe("PhoneNextSteps", () => {
  it("lists overdue and missing steps under headings with counts, and leaves out upcoming ones", () => {
    setup();
    const overdue = screen.getByRole("region", { name: "Overdue, 1" });
    expect(within(overdue).getByText("Northfold overshirts")).not.toBeNull();
    expect(within(overdue).getByTestId("deal-card-next-step").textContent).toBe(
      "Overdue 2d · Send costing",
    );
    expect(within(overdue).getByText("Sam Ortiz · Sampling")).not.toBeNull();
    const none = screen.getByRole("region", { name: "No next step, 1" });
    expect(within(none).getByText("Marlowe fleece")).not.toBeNull();
    expect(screen.queryByText("Harlow hoodies")).toBeNull();
  });

  it("marks the step done and refreshes", async () => {
    const { completeActivityAction } = await import("@/features/activities/actions");
    vi.mocked(completeActivityAction).mockResolvedValue({ ok: true, value: { id: "a1" } });
    const onChanged = setup();
    fireEvent.click(screen.getByRole("button", { name: "Done: Northfold overshirts" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(completeActivityAction).toHaveBeenCalledWith({ id: "a1", done: true }, null);
  });

  it("adds a next step with a required description and a due day", async () => {
    const { createActivityAction } = await import("@/features/activities/actions");
    vi.mocked(createActivityAction).mockResolvedValue({ ok: true, value: { id: "n1" } });
    const onChanged = setup();
    fireEvent.click(screen.getByRole("button", { name: "Add step: Marlowe fleece" }));
    fireEvent.click(screen.getByRole("button", { name: "Add step" }));
    expect(screen.getByRole("alert").textContent).toBe("Describe the next step.");
    expect(createActivityAction).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("What's the next step?"), {
      target: { value: "Chase fabric swatches" },
    });
    fireEvent.click(screen.getByRole("radio", { name: "Tomorrow" }));
    fireEvent.click(screen.getByRole("button", { name: "Add step" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(vi.mocked(createActivityAction).mock.calls[0]?.[0]).toMatchObject({
      typeId: "t1",
      subject: "Chase fabric swatches",
      dealId: "d2",
      allDay: true,
    });
  });
});
