// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const connectCalendarStart = vi.fn();
const disconnectCalendarAction = vi.fn();
const refresh = vi.fn();

vi.mock("@/features/calendar/actions", () => ({
  connectCalendarStart: () => connectCalendarStart(),
  disconnectCalendarAction: (csrf: string | null) => disconnectCalendarAction(csrf),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf-token" }));

import { CalendarSyncClient, type CalendarView } from "./CalendarSyncClient";

const connected: CalendarView = {
  emailAddress: "karan@example.com",
  status: "connected",
  lastSyncAtIso: "2026-12-19T12:00:00.000Z",
  lastErrorId: null,
};

beforeEach(() => {
  connectCalendarStart.mockReset();
  disconnectCalendarAction.mockReset();
  refresh.mockReset();
});
afterEach(cleanup);

describe("Calendar settings", () => {
  it("offers to connect when no calendar is connected", () => {
    render(<CalendarSyncClient calendar={null} googleConfigured />);
    expect(screen.getByText("No calendar is connected yet.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Connect Google Calendar" })).toBeInTheDocument();
  });

  it("says what syncs and what never does", () => {
    render(<CalendarSyncClient calendar={null} googleConfigured />);
    expect(screen.getByText(/only meetings with at least one CRM contact/i)).toBeInTheDocument();
    expect(screen.getByText(/descriptions are never copied/i)).toBeInTheDocument();
  });

  it("sends you to Google to connect", async () => {
    connectCalendarStart.mockResolvedValue({ ok: true, value: { url: "/google" } });
    const assign = vi.fn();
    Object.defineProperty(window, "location", {
      value: {
        set href(v: string) {
          assign(v);
        },
      },
      configurable: true,
    });
    render(<CalendarSyncClient calendar={null} googleConfigured />);
    fireEvent.click(screen.getByRole("button", { name: "Connect Google Calendar" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/google"));
  });

  it("shows the connected calendar and lets you disconnect it", async () => {
    disconnectCalendarAction.mockResolvedValue({ ok: true, value: { disconnected: true } });
    render(<CalendarSyncClient calendar={connected} googleConfigured />);
    expect(screen.getByText("Connected as karan@example.com")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    await waitFor(() => expect(disconnectCalendarAction).toHaveBeenCalledWith("csrf-token"));
    expect(refresh).toHaveBeenCalled();
  });

  it("asks you to reconnect when Google withdrew access", () => {
    render(
      <CalendarSyncClient
        calendar={{ ...connected, status: "error", lastErrorId: "E_CAL_005" }}
        googleConfigured
      />,
    );
    expect(screen.getByText("Needs reconnecting")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reconnect" })).toBeInTheDocument();
  });

  it("says when Google sign-in is not set up for this server", () => {
    render(<CalendarSyncClient calendar={null} googleConfigured={false} />);
    expect(screen.getByText("Google sign-in is not set up for this server.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Connect Google Calendar" })).toBeNull();
  });
});
