// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BoardLostDialog } from "./BoardLostDialog";

afterEach(cleanup);

function setup(options: Array<{ id: string; name: string }>) {
  const onConfirm = vi.fn();
  render(
    <BoardLostDialog
      dealTitle="Northfold overshirts"
      options={options}
      pending={false}
      onCancel={vi.fn()}
      onConfirm={onConfirm}
    />,
  );
  return onConfirm;
}

describe("BoardLostDialog", () => {
  it("names the deal being closed", () => {
    setup([{ id: "r1", name: "Price too high" }]);
    expect(screen.getByText("Northfold overshirts")).not.toBeNull();
  });

  it("refuses to confirm without a reason and says why", () => {
    const onConfirm = setup([{ id: "r1", name: "Price too high" }]);
    fireEvent.click(screen.getByRole("button", { name: "Mark as lost" }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("Choose why this deal was lost.");
  });

  it("requires a written reason when no presets exist, then confirms with it", () => {
    const onConfirm = setup([]);
    fireEvent.click(screen.getByRole("button", { name: "Mark as lost" }));
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Why was this deal lost?"), {
      target: { value: "Buyer went quiet" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Mark as lost" }));
    expect(onConfirm).toHaveBeenCalledWith({
      lostReasonId: null,
      lostReason: "Buyer went quiet",
      summary: "Buyer went quiet",
    });
  });
});
