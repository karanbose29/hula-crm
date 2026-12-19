// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { FreeBusyIndicator } from "./FreeBusyIndicator";
import { VideoCallField } from "./VideoCallField";

afterEach(() => {
  cleanup();
});

it("FreeBusyIndicator shows a busy signal when busy and free otherwise", () => {
  const { rerender } = render(<FreeBusyIndicator busy={true} />);
  expect(screen.getByText(/busy/i)).toBeInTheDocument();
  rerender(<FreeBusyIndicator busy={false} />);
  expect(screen.getByText(/free/i)).toBeInTheDocument();
});

it("VideoCallField does not invent a link, since only a real meeting has one", () => {
  render(<VideoCallField value="" onChange={vi.fn()} />);
  expect(screen.queryByRole("button", { name: /add video call link/i })).toBeNull();
});

it("VideoCallField takes a pasted meeting link", () => {
  const onChange = vi.fn();
  render(<VideoCallField value="" onChange={onChange} />);
  fireEvent.change(screen.getByRole("textbox", { name: "Video call link" }), {
    target: { value: "https://meet.google.com/abc-defg-hij" },
  });
  expect(onChange).toHaveBeenCalledWith("https://meet.google.com/abc-defg-hij");
});

it("VideoCallField keeps the box while a link is half typed", () => {
  render(<VideoCallField value="https://me" onChange={vi.fn()} />);
  expect(screen.getByRole("textbox", { name: "Video call link" })).toHaveValue("https://me");
  expect(screen.queryByRole("link", { name: "Join video call" })).toBeNull();
});

it("VideoCallField opens a saved link in a new tab", () => {
  render(<VideoCallField value="https://meet.google.com/abc-defg-hij" onChange={vi.fn()} />);
  const link = screen.getByRole("link", { name: "Join video call" });
  expect(link.getAttribute("href")).toBe("https://meet.google.com/abc-defg-hij");
  expect(link.getAttribute("target")).toBe("_blank");
  expect(link.getAttribute("rel")).toContain("noreferrer");
});

it("VideoCallField removes the link", () => {
  const onChange = vi.fn();
  render(<VideoCallField value="https://meet.example/abc" onChange={onChange} />);
  fireEvent.click(screen.getByRole("button", { name: /remove video call link/i }));
  expect(onChange).toHaveBeenCalledWith("");
});
