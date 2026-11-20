import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ReceiptPrototypePage } from "../features/prototypes/PrototypePages";
import { getReceiptAllocationSummary } from "../features/prototypes/prototypeValidation";

describe("finance prototypes", () => {
  it("blocks receipt over-allocation and preserves exact decimal totals", () => {
    const exact = getReceiptAllocationSummary("100.00", ["0.10", "0.20"]);
    expect(exact).toEqual({ total: "0.30" });
    expect(
      getReceiptAllocationSummary("100.00", ["60.00", "40.01"]).error,
    ).toBe("Allocations cannot exceed the receipt amount.");

    render(<ReceiptPrototypePage />);
    fireEvent.change(screen.getByLabelText("Invoice 2048 allocation (₹)"), {
      target: { value: "84200.01" },
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Allocations cannot exceed the receipt amount.",
    );
  });
});
