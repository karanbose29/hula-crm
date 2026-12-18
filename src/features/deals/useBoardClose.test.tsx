// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import type React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BoardData } from "./boardCache";
import { useBoardClose } from "./useBoardClose";

vi.mock("./updateAction");
vi.mock("@/features/deal-workspace/actions");
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));

afterEach(cleanup);

const card = {
  id: "d1",
  title: "Northfold overshirts",
  value: null,
  stageId: "s1",
  boardPosition: "1",
  ownerId: "u",
  personId: null,
  orgId: null,
  nextActivityAt: null,
  lastActivityAt: null,
  stageEnteredAt: new Date(),
  updatedAt: new Date("2026-12-01T00:00:00Z"),
};

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  client.setQueryData<BoardData>(["board", "p1"], { cards: [card] });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const hook = renderHook(
    () => useBoardClose({ pipelineId: "p1", cards: [card], lostReasonOptions: [] }),
    { wrapper },
  );
  return { client, hook };
}

describe("useBoardClose", () => {
  it("opens the lost dialog on a Lost drop instead of closing at once", async () => {
    const { markLostAction } = await import("@/features/deal-workspace/actions");
    const { hook } = setup();
    act(() => hook.result.current.onZoneDrop("d1", "deal-zone-lost"));
    render(<div>{hook.result.current.dialog}</div>);
    expect(screen.getByRole("dialog")).not.toBeNull();
    expect(markLostAction).not.toHaveBeenCalled();
  });

  it("closes a Won drop at once and offers Undo", async () => {
    const { updateDealAction } = await import("./updateAction");
    const { toast } = await import("sonner");
    vi.mocked(updateDealAction).mockResolvedValue({ ok: true, value: { id: "d1" } } as never);
    const { hook } = setup();
    act(() => hook.result.current.onZoneDrop("d1", "deal-zone-won"));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    const [message, options] = vi.mocked(toast).mock.calls[0] ?? [];
    expect(message).toBe('Marked "Northfold overshirts" as won');
    expect(options).toMatchObject({ action: { label: "Undo" } });
  });

  it("says the save failed and restores the card when Won is refused", async () => {
    const { updateDealAction } = await import("./updateAction");
    const { toast } = await import("sonner");
    vi.mocked(updateDealAction).mockResolvedValue({ ok: false, error: { id: "E_X" } } as never);
    const { client, hook } = setup();
    act(() => hook.result.current.onZoneDrop("d1", "deal-zone-won"));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Couldn't save. The deal is back where it was."),
    );
    expect(client.getQueryData<BoardData>(["board", "p1"])?.cards.map((c) => c.id)).toEqual(["d1"]);
  });
});
