import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  InvoicePrototypePage,
  ReceiptPrototypePage,
} from "../features/prototypes/PrototypePages";
import { getReceiptAllocationSummary } from "../features/prototypes/prototypeValidation";

describe("finance prototypes", () => {
  it("validates invoice amounts before adding a line", () => {
    render(<InvoicePrototypePage />);
    fireEvent.change(screen.getByLabelText("Line amount (₹)"), {
      target: { value: "1.2.3" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add invoice line" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter a valid invoice amount.",
    );
    expect(screen.getByText("₹ 0.00")).toBeVisible();
  });

  it("sums invoice lines using decimal-safe totals", () => {
    render(<InvoicePrototypePage />);
    const amount = screen.getByLabelText("Line amount (₹)");
    fireEvent.change(amount, { target: { value: "0.10" } });
    fireEvent.click(screen.getByRole("button", { name: "Add invoice line" }));
    fireEvent.change(amount, { target: { value: "0.20" } });
    fireEvent.click(screen.getByRole("button", { name: "Add invoice line" }));
    expect(screen.getByText("₹ 0.30")).toBeVisible();
  });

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
