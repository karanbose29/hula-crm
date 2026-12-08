// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { BrandMark } from "./BrandMark";

afterEach(cleanup);

it("shows the Hula wordmark, named for screen readers", () => {
  render(<BrandMark />);
  const logo = screen.getByRole("img", { name: "Hula CRM" });
  expect(logo.getAttribute("src")).toContain("hula-wordmark.png");
});
