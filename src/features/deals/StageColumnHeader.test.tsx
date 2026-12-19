// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { StageColumnHeader } from "./StageColumnHeader";

afterEach(cleanup);

describe("StageColumnHeader", () => {
  it("names the stage as a heading with its deal count and total", () => {
    render(<StageColumnHeader name="Sampling" dealCount={3} total="$96,000" menu={null} />);
    expect(screen.getByRole("heading", { level: 2, name: "Sampling" })).not.toBeNull();
    expect(screen.getByTestId("stage-deal-count").textContent).toBe("3");
    expect(screen.getByTestId("stage-total").textContent).toBe("$96,000");
  });

  it("draws no coloured funnel band", () => {
    const { container } = render(
      <StageColumnHeader name="Enquiry" dealCount={0} total="$0" menu={null} />,
    );
    expect(container.innerHTML).not.toContain("clip-path");
    expect(container.innerHTML).not.toContain("background-color");
  });
});
