import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { DashboardPreviewContext } from "../features/shell/DashboardPreviewContext";
import { ExecutiveDashboardPage } from "../features/prototypes/ExecutivePage";
import { ReceiptPrototypePage } from "../features/prototypes/PrototypePages";
import type { DashboardState } from "../features/shell/DashboardPreviewContext";

function ReceiptHarness({
  initialState = "ready",
}: {
  initialState?: DashboardState;
}) {
  const [state, setState] = useState(initialState);
  return (
    <MemoryRouter initialEntries={["/prototypes/receipts"]}>
      <DashboardPreviewContext.Provider value={{ state, setState }}>
        <a href="#receipt-amount">Receipt amount</a>
        <a
          href="https://example.test"
          onClick={(event) => event.preventDefault()}
        >
          External destination
        </a>
        <a
          href={window.location.pathname}
          onClick={(event) => event.preventDefault()}
        >
          Current location
        </a>
        <Routes>
          <Route
            path="/prototypes/receipts"
            element={
              <>
                <h1>Receipts</h1>
                <ReceiptPrototypePage />
              </>
            }
          />
          <Route
            path="/prototypes/invoices"
            element={<h1>Invoices destination</h1>}
          />
        </Routes>
      </DashboardPreviewContext.Provider>
      <Link to="/prototypes/invoices">Invoices</Link>
    </MemoryRouter>
  );
}

function setReceiptAmount(value: string) {
  fireEvent.change(screen.getByRole("textbox", { name: /Amount \(Rs\)/ }), {
    target: { value },
  });
}

describe("receipt allocation prototype", () => {
  it("shows only issued invoices with a positive balance", () => {
    render(<ReceiptHarness />);

    expect(screen.getAllByRole("row")).toHaveLength(7);
    expect(screen.getByText("SAMPLE-R-3001")).toBeVisible();
    expect(screen.queryByText("SAMPLE-R-DRAFT")).not.toBeInTheDocument();
    expect(screen.queryByText("SAMPLE-R-CANCELLED")).not.toBeInTheDocument();
    expect(screen.getByText("02 Dec 2026")).toBeVisible();
    expect(screen.getAllByText(/^Overdue by \d+ days$/).length).toBeGreaterThan(
      0,
    );
  });

  it("allocates oldest first, clears allocations, and confirms customer changes", () => {
    render(<ReceiptHarness />);
    fireEvent.change(screen.getByLabelText("Customer"), {
      target: { value: "sample-customer-01" },
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    setReceiptAmount("20000.00");
    fireEvent.click(
      screen.getByRole("button", { name: "Allocate oldest first" }),
    );
    expect(screen.getByLabelText("Allocate to SAMPLE-R-3001")).toHaveValue(
      "12500.00",
    );
    expect(screen.getByLabelText("Allocate to SAMPLE-R-3002")).toHaveValue(
      "7500.00",
    );

    fireEvent.change(screen.getByLabelText("Customer"), {
      target: { value: "sample-customer-02" },
    });
    expect(
      screen.getByRole("dialog", {
        name: "Change customer and clear allocations?",
      }),
    ).toBeVisible();
    expect(screen.getByLabelText("Customer")).toHaveValue("sample-customer-01");
    fireEvent.click(screen.getByRole("button", { name: "Change customer" }));
    expect(screen.getByLabelText("Customer")).toHaveValue("sample-customer-02");
    expect(
      screen.getByRole("heading", { name: "No outstanding invoices" }),
    ).toBeVisible();
    expect(screen.queryByLabelText("Allocate to SAMPLE-R-3001")).toBeNull();
    expect(screen.getByLabelText("Customer")).toHaveFocus();
  });

  it("clears allocations and exposes a row-specific cap error without counting it", () => {
    render(<ReceiptHarness />);
    setReceiptAmount("20000.00");
    fireEvent.click(
      screen.getByRole("button", { name: "Allocate oldest first" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Clear allocations" }));
    expect(screen.getByLabelText("Allocate to SAMPLE-R-3001")).toHaveValue("");

    setReceiptAmount("100000.00");
    fireEvent.change(screen.getByLabelText("Allocate to SAMPLE-R-3001"), {
      target: { value: "12500.01" },
    });
    expect(
      screen.getByText("Cannot exceed balance of Rs 12,500.00"),
    ).toBeVisible();
    const summary = screen.getByLabelText("Receipt summary");
    expect(within(summary).getAllByText("₹ 0.00")).toHaveLength(1);
    expect(within(summary).getAllByText("₹ 1,00,000.00")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Save receipt" }));
    expect(
      screen.getByRole("alert", {
        name: "Fix 1 receipt field before continuing",
      }),
    ).toHaveFocus();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows advance, exact, and over-allocation states with decimal-safe totals", () => {
    render(<ReceiptHarness />);
    setReceiptAmount("150000.00");
    fireEvent.click(
      screen.getByRole("button", { name: "Allocate oldest first" }),
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "This amount will be held as an advance on the customer's account.",
    );
    expect(screen.getByText("₹ 46,400.01", { exact: true })).toBeVisible();

    setReceiptAmount("103599.99");
    expect(screen.getByRole("status")).toHaveTextContent("Fully allocated.");

    setReceiptAmount("100000.00");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Allocated amount exceeds the receipt by Rs 3,599.99.",
    );
    expect(screen.getByRole("button", { name: "Save receipt" })).toBeDisabled();
  });

  it("keeps a one-paisa invoice and any excess as a one-paisa advance", () => {
    render(<ReceiptHarness />);
    fireEvent.change(screen.getByLabelText("Customer"), {
      target: { value: "sample-customer-03" },
    });
    setReceiptAmount("0.02");
    fireEvent.click(
      screen.getByRole("button", { name: "Allocate oldest first" }),
    );
    expect(screen.getByLabelText("Allocate to SAMPLE-R-3007")).toHaveValue(
      "0.01",
    );
    expect(
      within(screen.getByLabelText("Receipt summary")).getAllByText("₹ 0.01", {
        exact: true,
      }),
    ).toHaveLength(2);
  });

  it("focuses linked validation errors and blocks missing payment references", () => {
    render(<ReceiptHarness />);
    fireEvent.change(screen.getByLabelText("Payment mode"), {
      target: { value: "upi" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save receipt" }));

    const errorSummary = screen.getByRole("alert", {
      name: "Fix 2 receipt fields before continuing",
    });
    expect(errorSummary).toHaveFocus();
    expect(errorSummary).toHaveTextContent("Enter the receipt amount.");
    expect(errorSummary).toHaveTextContent(
      "Reference is required for this payment mode.",
    );
    const reference = screen.getByRole("textbox", { name: /Reference/ });
    expect(reference).toHaveAttribute("aria-invalid", "true");
    expect(reference).toHaveAttribute(
      "aria-describedby",
      "receipt-reference-error",
    );
  });

  it("reports missing customer and future receipt date with linked errors", () => {
    render(<ReceiptHarness />);
    fireEvent.change(screen.getByLabelText("Customer"), {
      target: { value: "" },
    });
    const tomorrow = new Date(Date.now() + 86_400_000)
      .toISOString()
      .slice(0, 10);
    fireEvent.change(screen.getByLabelText("Receipt date"), {
      target: { value: tomorrow },
    });
    setReceiptAmount("100.00");
    fireEvent.click(screen.getByRole("button", { name: "Save receipt" }));

    expect(
      screen.getByRole("alert", {
        name: "Fix 2 receipt fields before continuing",
      }),
    ).toHaveFocus();
    expect(screen.getAllByText("Select a customer.")).toHaveLength(2);
    expect(
      screen.getAllByText("Receipt date cannot be in the future."),
    ).toHaveLength(2);
    expect(
      screen.getByRole("button", { name: "Save receipt" }),
    ).not.toBeDisabled();
  });

  it("validates malformed money immediately and never accepts exponent notation", () => {
    render(<ReceiptHarness />);
    setReceiptAmount("1e3");
    expect(
      screen.getByRole("textbox", { name: /Amount \(Rs\)/ }),
    ).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText(/up to two decimals/)).toBeVisible();

    setReceiptAmount(".25");
    expect(screen.getByText(/up to two decimals/)).toBeVisible();
  });

  it("confirms a mock save, reports the server placeholder, and retains the attempt key on retry", () => {
    render(<ReceiptHarness />);
    setReceiptAmount("100.00");
    fireEvent.click(screen.getByRole("button", { name: "Save receipt" }));
    const dialog = screen.getByRole("dialog", { name: "Save this receipt?" });
    expect(dialog).toHaveTextContent(
      "A real receipt would post to the ledger on the server. Nothing is saved in this prototype.",
    );
    const key = screen.getByLabelText("Development details").textContent;
    expect(key).toMatch(/[0-9a-f]{32}/);

    fireEvent.click(screen.getByRole("button", { name: "Review receipt" }));
    fireEvent.click(screen.getByRole("button", { name: "Save receipt" }));
    expect(screen.getByLabelText("Development details").textContent).toBe(key);

    fireEvent.click(screen.getByRole("button", { name: "Confirm save" }));
    expect(
      screen.getByText("Receipt number: assigned by server"),
    ).toBeVisible();
    expect(screen.getByText("Nothing was posted or saved.")).toBeVisible();
  });

  it("traps focus in dialogs, closes with Escape, and restores focus", () => {
    render(<ReceiptHarness />);
    setReceiptAmount("100.00");
    const saveButton = screen.getByRole("button", { name: "Save receipt" });
    saveButton.focus();
    fireEvent.click(saveButton);
    const cancel = screen.getByRole("button", { name: "Review receipt" });
    const confirm = screen.getByRole("button", { name: "Confirm save" });
    expect(cancel).toHaveFocus();
    fireEvent.keyDown(cancel, { key: "Enter" });
    expect(cancel).toHaveFocus();
    fireEvent.keyDown(cancel, { key: "Tab", shiftKey: true });
    expect(confirm).toHaveFocus();
    fireEvent.keyDown(confirm, { key: "Tab" });
    expect(cancel).toHaveFocus();
    fireEvent.keyDown(cancel, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(saveButton).toHaveFocus();
  });

  it("guards internal navigation until receipt changes are discarded", () => {
    render(<ReceiptHarness />);
    setReceiptAmount("100.00");
    document.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    fireEvent.click(screen.getByRole("link", { name: "External destination" }));
    fireEvent.click(screen.getByRole("link", { name: "Current location" }));
    fireEvent.click(screen.getByRole("link", { name: "Receipt amount" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: "Invoices" }));
    expect(
      screen.getByRole("dialog", { name: "Discard receipt changes?" }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Discard changes" }));
    expect(
      screen.getByRole("heading", { name: "Invoices destination" }),
    ).toBeVisible();
  });

  it("supports loading, empty, error, and retry preview states", () => {
    const { unmount } = render(<ReceiptHarness initialState="loading" />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Loading sample outstanding invoices.",
    );

    unmount();
    render(<ReceiptHarness initialState="error" />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Outstanding invoices unavailable",
    );
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(screen.getByLabelText("Allocate to SAMPLE-R-3001")).toBeVisible();

    fireEvent.change(screen.getByLabelText("Customer"), {
      target: { value: "sample-customer-02" },
    });
    expect(
      screen.getByRole("heading", { name: "No outstanding invoices" }),
    ).toBeVisible();
  });

  it("shows the empty preview state and defaults to ready without a provider", () => {
    const { unmount } = render(<ReceiptHarness initialState="empty" />);
    expect(
      screen.getByRole("heading", { name: "No outstanding invoices" }),
    ).toBeVisible();
    unmount();
    render(
      <MemoryRouter initialEntries={["/prototypes/receipts"]}>
        <ReceiptPrototypePage />
      </MemoryRouter>,
    );
    expect(screen.getByLabelText("Allocate to SAMPLE-R-3001")).toBeVisible();
  });

  it("renders the executive summary preview", () => {
    render(
      <MemoryRouter>
        <ExecutiveDashboardPage />
      </MemoryRouter>,
    );
    expect(
      screen.getByRole("heading", {
        name: "Revenue vs collections trend",
      }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: /Billed sales .*View/ }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: /Collections .*View/ }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "GST compliance checklist" }),
    ).toBeVisible();
  });
});
