// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type React from "react";
import { describe, expect, it, vi } from "vitest";
import type { BoardData } from "./boardCache";
import { useBoardPipelineMove } from "./useBoardPipelineMove";

vi.mock("./moveAction");
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));

const card = {
  id: "d1",
  title: "Northfold overshirts",
  value: null,
  stageId: "s2",
  boardPosition: "1",
  ownerId: "u",
  personId: null,
  orgId: null,
  nextActivityAt: null,
  lastActivityAt: null,
  stageEnteredAt: new Date(),
  updatedAt: new Date("2026-12-01T00:00:00Z"),
};
const target = {
  pipelineId: "p2",
  pipelineName: "Repeat orders",
  stageId: "r2",
  stageName: "Costing",
};

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  client.setQueryData<BoardData>(["board", "p1"], { cards: [card] });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const hook = renderHook(() => useBoardPipelineMove("p1"), { wrapper });
  return { client, hook };
}

const ids = (client: QueryClient) =>
  client.getQueryData<BoardData>(["board", "p1"])?.cards.map((c) => c.id);

describe("useBoardPipelineMove", () => {
  it("takes the card off this board, sends the move and offers Undo", async () => {
    const { movePipelineAction } = await import("./moveAction");
    const { toast } = await import("sonner");
    vi.mocked(movePipelineAction).mockResolvedValue({
      ok: true,
      deal: { id: "d1", updatedAt: "2026-12-19T10:00:00.000Z" },
    });
    const { client, hook } = setup();
    act(() => hook.result.current.moveToPipeline(card, target));
    expect(ids(client)).toEqual([]);
    expect(movePipelineAction).toHaveBeenCalledWith(
      {
        dealId: "d1",
        toPipelineId: "p2",
        toStageId: "r2",
        expectedUpdatedAt: "2026-12-01T00:00:00.000Z",
      },
      null,
    );
    await waitFor(() => expect(toast).toHaveBeenCalled());
    const [message, options] = vi.mocked(toast).mock.calls.at(-1) ?? [];
    expect(message).toBe('Moved "Northfold overshirts" to Repeat orders, Costing');
    expect(options).toMatchObject({ action: { label: "Undo" } });
  });

  it("puts the card back and says so when the move is refused", async () => {
    const { movePipelineAction } = await import("./moveAction");
    const { toast } = await import("sonner");
    vi.mocked(movePipelineAction).mockResolvedValue({ ok: false, error: { id: "E_DEAL_021" } });
    const { client, hook } = setup();
    act(() => hook.result.current.moveToPipeline(card, target));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Couldn't save. The deal is back where it was."),
    );
    expect(ids(client)).toEqual(["d1"]);
  });

  it("Undo moves the deal back to its old pipeline and stage", async () => {
    const { movePipelineAction } = await import("./moveAction");
    const { toast } = await import("sonner");
    vi.mocked(movePipelineAction).mockResolvedValue({
      ok: true,
      deal: { id: "d1", updatedAt: "2026-12-19T10:00:00.000Z" },
    });
    const { hook } = setup();
    act(() => hook.result.current.moveToPipeline(card, target));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    const options = vi.mocked(toast).mock.calls.at(-1)?.[1] as unknown as {
      action: { onClick: () => void };
    };
    act(() => options.action.onClick());
    await waitFor(() =>
      expect(movePipelineAction).toHaveBeenLastCalledWith(
        {
          dealId: "d1",
          toPipelineId: "p1",
          toStageId: "s2",
          expectedUpdatedAt: "2026-12-19T10:00:00.000Z",
        },
        null,
      ),
    );
  });
});
