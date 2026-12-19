// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MarkLostDialog } from "./MarkLostDialog";

vi.mock("./actions");
vi.mock("@/features/deal-workspace/DealActionErrorProvider", () => ({
  useDealActionError: () => vi.fn(),
}));

afterEach(cleanup);

function setup(options: Array<{ id: string; name: string }>) {
  render(
    <MarkLostDialog
      dealId="11111111-1111-4111-8111-111111111111"
      open
      onOpenChange={vi.fn()}
      lostReasonOptions={options}
      onSuccess={vi.fn()}
    />,
  );
}

describe("MarkLostDialog", () => {
  it("no longer offers closing without a reason", () => {
    setup([{ id: "r1", name: "Price too high" }]);
    expect(screen.queryByText("No preset reason")).toBeNull();
    expect(screen.queryByText("Comments (optional)")).toBeNull();
  });

  it("refuses to submit without a reason and says why", async () => {
    const { markLostAction } = await import("./actions");
    setup([{ id: "r1", name: "Price too high" }]);
    fireEvent.click(screen.getByRole("button", { name: "Mark as lost" }));
    expect(screen.getByRole("alert").textContent).toBe("Choose why this deal was lost.");
    expect(markLostAction).not.toHaveBeenCalled();
  });

  it("submits a written reason when the company has no presets", async () => {
    const { markLostAction } = await import("./actions");
    vi.mocked(markLostAction).mockResolvedValue({ ok: true, value: { id: "d1" } });
    setup([]);
    fireEvent.change(screen.getByLabelText("Why was this deal lost?"), {
      target: { value: "Buyer went quiet" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Mark as lost" }));
    await waitFor(() =>
      expect(markLostAction).toHaveBeenCalledWith(
        {
          dealId: "11111111-1111-4111-8111-111111111111",
          lostReasonId: null,
          lostReason: "Buyer went quiet",
        },
        null,
      ),
    );
  });
});
