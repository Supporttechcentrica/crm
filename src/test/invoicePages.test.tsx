import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import {
  DashboardPreviewContext,
  type DashboardState,
} from "../features/shell/DashboardPreviewContext";
import {
  InvoiceBuilderPage,
  InvoiceListPage,
} from "../features/prototypes/InvoicePages";
import { sampleInvoices } from "../features/prototypes/invoiceFixtures";

function InvoiceListHarness({
  initialState = "ready",
}: {
  initialState?: DashboardState;
}) {
  const [state, setState] = useState(initialState);
  return (
    <MemoryRouter initialEntries={["/prototypes/invoices"]}>
      <DashboardPreviewContext.Provider value={{ state, setState }}>
        <button type="button" onClick={() => setState("loading")}>
          Set loading state
        </button>
        <button type="button" onClick={() => setState("empty")}>
          Set empty state
        </button>
        <button type="button" onClick={() => setState("error")}>
          Set error state
        </button>
        <button type="button">Unrelated navigation source</button>
        <a href="#invoice-lines-title">Jump to invoice lines</a>
        <a
          href="https://example.test"
          onClick={(event) => event.preventDefault()}
        >
          External link
        </a>
        <a
          href="/prototypes/invoices/new"
          onClick={(event) => event.preventDefault()}
        >
          Current route
        </a>
        <Routes>
          <Route path="/prototypes/invoices" element={<InvoiceListPage />} />
          <Route
            path="/prototypes/invoices/new"
            element={
              <>
                <h1>Invoice builder route</h1>
                <InvoiceBuilderPage />
              </>
            }
          />
        </Routes>
      </DashboardPreviewContext.Provider>
    </MemoryRouter>
  );
}

function InvoiceBuilderHarness() {
  return (
    <MemoryRouter initialEntries={["/prototypes/invoices/new"]}>
      <a href="#invoice-lines-title">Jump to invoice lines</a>
      <a
        href="https://example.test"
        onClick={(event) => event.preventDefault()}
      >
        External link
      </a>
      <a
        href={window.location.pathname}
        onClick={(event) => event.preventDefault()}
      >
        Current route
      </a>
      <Routes>
        <Route
          path="/prototypes/invoices/new"
          element={
            <>
              <Link to="/dashboard">Dashboard</Link>
              <InvoiceBuilderPage />
            </>
          }
        />
        <Route path="/dashboard" element={<h1>Dashboard destination</h1>} />
      </Routes>
    </MemoryRouter>
  );
}

function fillValidLine() {
  fireEvent.change(screen.getByRole("combobox", { name: /Customer/ }), {
    target: { value: "sample-customer-01" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Add line" }));
  fireEvent.change(screen.getByLabelText("Item 1"), {
    target: { value: "Sample consulting service" },
  });
  fireEvent.change(screen.getByLabelText("Rate 1"), {
    target: { value: "100.00" },
  });
}

describe("invoice list prototype", () => {
  it("shows 48 sample invoices across the supported statuses and paginates", () => {
    render(<InvoiceListHarness />);

    expect(sampleInvoices).toHaveLength(48);
    expect(screen.getByText("Showing 1-25 of 48")).toBeVisible();
    expect(screen.getByRole("button", { name: "All 48" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Draft 16" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Issued 16" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Cancelled 16" })).toBeVisible();
    expect(screen.getAllByText("Cancelled").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/days overdue/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByText("Showing 26-48 of 48")).toBeVisible();
    fireEvent.change(screen.getByLabelText("Rows per page"), {
      target: { value: "50" },
    });
    expect(screen.getByText("Showing 1-48 of 48")).toBeVisible();
  });

  it("filters by status, customer, search, and date and supports sorting and density", () => {
    render(<InvoiceListHarness />);

    fireEvent.click(screen.getByRole("button", { name: "Issued 16" }));
    expect(screen.getByText("Showing 1-16 of 16")).toBeVisible();
    const tableBody = screen.getByRole("table").querySelector("tbody")!;
    expect(within(tableBody).getAllByText("Issued").length).toBeGreaterThan(0);
    expect(within(tableBody).queryByText("Cancelled")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "All 48" }));
    fireEvent.change(screen.getByLabelText("Filter by customer"), {
      target: { value: "sample-customer-01" },
    });
    expect(screen.getByText("12 sample invoices")).toBeVisible();
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search invoices" }),
      {
        target: { value: "SAMPLE-2048" },
      },
    );
    expect(screen.getByText("1 sample invoice")).toBeVisible();

    fireEvent.change(screen.getByLabelText("Filter by customer"), {
      target: { value: "all" },
    });
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search invoices" }),
      {
        target: { value: "" },
      },
    );
    fireEvent.click(screen.getByRole("button", { name: "Sort by Amount" }));
    expect(
      within(screen.getByRole("table").querySelector("tbody")!).getAllByRole(
        "row",
      )[0],
    ).toHaveTextContent("SAMPLE-2055");

    const compact = screen.getByRole("button", { name: "Compact" });
    fireEvent.click(compact);
    expect(compact).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("table").parentElement).toHaveClass("is-compact");

    const selectedDate = sampleInvoices[0].invoiceDate;
    fireEvent.change(screen.getByLabelText("From date"), {
      target: { value: selectedDate },
    });
    fireEvent.change(screen.getByLabelText("To date"), {
      target: { value: selectedDate },
    });
    expect(screen.getByText("1 sample invoice")).toBeVisible();
  });

  it("renders loading, empty, and recoverable error states", () => {
    render(<InvoiceListHarness />);

    fireEvent.click(screen.getByRole("button", { name: "Set loading state" }));
    expect(screen.getByRole("status")).toHaveTextContent(
      "Loading sample invoices.",
    );

    fireEvent.click(screen.getByRole("button", { name: "Set empty state" }));
    expect(
      screen.getByRole("heading", { name: "No invoices yet" }),
    ).toBeVisible();
    expect(screen.getByText("0 sample invoices")).toBeVisible();
    fireEvent.click(screen.getByRole("link", { name: "New invoice" }));
    expect(
      screen.getByRole("heading", { name: "Invoice builder route" }),
    ).toBeVisible();
  });

  it("retries the error state and returns to the sample list", () => {
    render(<InvoiceListHarness initialState="error" />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Invoice list unavailable",
    );
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(screen.getByText("Showing 1-25 of 48")).toBeVisible();
  });

  it("searches customer names and GSTINs and shows a no-match state", () => {
    render(<InvoiceListHarness />);
    const search = screen.getByRole("searchbox", {
      name: "Search invoices",
    });

    fireEvent.change(search, { target: { value: "Demo Trading House" } });
    expect(screen.getByText("12 sample invoices")).toBeVisible();
    expect(screen.getAllByText("Demo Trading House").length).toBeGreaterThan(0);

    fireEvent.change(search, { target: { value: "29SAMPLE0000A1Z5" } });
    expect(screen.getByText("12 sample invoices")).toBeVisible();

    fireEvent.change(search, { target: { value: "not a sample record" } });
    expect(
      screen.getByRole("heading", { name: "No matching invoices" }),
    ).toBeVisible();
    expect(
      screen.getByText(
        "Try changing the search or filters to find sample invoices.",
      ),
    ).toBeVisible();
  });

  it("sorts text and numeric columns in both directions and announces row actions", () => {
    render(<InvoiceListHarness />);

    fireEvent.click(screen.getByRole("button", { name: "Sort by Customer" }));
    expect(
      screen.getByRole("columnheader", { name: /Customer/ }),
    ).toHaveAttribute("aria-sort", "ascending");
    fireEvent.click(screen.getByRole("button", { name: "Sort by Customer" }));
    expect(
      screen.getByRole("columnheader", { name: /Customer/ }),
    ).toHaveAttribute("aria-sort", "descending");

    fireEvent.click(screen.getByRole("button", { name: "Sort by Balance" }));
    fireEvent.click(screen.getByRole("button", { name: "Sort by Balance" }));
    const firstRow = within(
      screen.getByRole("table").querySelector("tbody")!,
    ).getAllByRole("row")[0];
    const invoiceNumber = within(firstRow).getAllByRole("link")[0].textContent;
    fireEvent.click(within(firstRow).getByText("More", { exact: true }));
    fireEvent.click(
      within(firstRow).getByRole("button", { name: "View details" }),
    );
    const message = screen.getByRole("status");
    expect(message).toHaveTextContent(
      `${invoiceNumber} is sample-only and cannot be changed.`,
    );
  });

  it("opens a sample invoice in the builder with its customer and amount", () => {
    render(<InvoiceListHarness />);
    fireEvent.click(
      screen.getByRole("link", {
        name: "Open SAMPLE-2048 sample in the invoice builder",
      }),
    );

    expect(
      screen.getByRole("heading", { name: "Invoice builder route" }),
    ).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Customer" })).toHaveValue(
      "sample-customer-01",
    );
    expect(screen.getByLabelText("Rate 1")).toHaveValue("12500.00");
  });
});

describe("invoice builder prototype", () => {
  it("adds, duplicates, removes, and advances through line controls with Enter", () => {
    render(<InvoiceBuilderHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    expect(screen.getAllByRole("row")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Duplicate line 1" }));
    expect(screen.getAllByRole("row")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Remove line 2" }));
    expect(screen.getAllByRole("row")).toHaveLength(2);

    const item = screen.getByLabelText("Item 1");
    item.focus();
    fireEvent.keyDown(item, { key: "Enter" });
    expect(screen.getByLabelText("HSN/SAC 1")).toHaveFocus();
    fireEvent.keyDown(item, { key: "ArrowDown" });
    expect(screen.getByLabelText("HSN/SAC 1")).toHaveFocus();
  });

  it("updates decimal-safe totals and switches between GST splits", () => {
    render(<InvoiceBuilderHarness />);
    fillValidLine();
    const summary = screen.getByRole("complementary", {
      name: "Invoice summary",
    });
    expect(within(summary).getByText("CGST")).toBeVisible();
    expect(within(summary).getByText("SGST")).toBeVisible();
    expect(within(summary).getByText("₹ 118.00")).toBeVisible();

    fireEvent.change(screen.getByRole("combobox", { name: /Customer/ }), {
      target: { value: "sample-customer-02" },
    });
    expect(within(summary).getByText("IGST")).toBeVisible();
    expect(within(summary).queryByText("CGST")).not.toBeInTheDocument();
    expect(within(summary).queryByText("SGST")).not.toBeInTheDocument();
  });

  it("focuses the validation summary and traps focus in the issue dialog", () => {
    render(<InvoiceBuilderHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Issue" }));
    const errorSummary = screen.getByRole("alert", {
      name: "Fix 2 invoice fields before continuing",
    });
    expect(errorSummary).toHaveFocus();

    fillValidLine();
    fireEvent.click(screen.getByRole("button", { name: "Issue" }));
    const dialog = screen.getByRole("dialog", { name: "Issue this invoice?" });
    expect(dialog).toHaveTextContent(
      "Issuing allocates the invoice number on the server and locks the invoice.",
    );
    const keepEditing = within(dialog).getByRole("button", {
      name: "Keep editing",
    });
    const confirmIssue = within(dialog).getByRole("button", {
      name: "Confirm issue",
    });
    expect(keepEditing).toHaveFocus();
    fireEvent.keyDown(keepEditing, { key: "Tab", shiftKey: true });
    expect(confirmIssue).toHaveFocus();
    fireEvent.keyDown(confirmIssue, { key: "Tab" });
    expect(keepEditing).toHaveFocus();
    fireEvent.keyDown(confirmIssue, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Issue" })).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Issue" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm issue" }));
    expect(screen.getByText("Status: Issued")).toBeVisible();
    expect(
      screen.getByText("Invoice number: assigned by server"),
    ).toBeVisible();
  });

  it("guards internal navigation until unsaved changes are discarded", () => {
    render(<InvoiceBuilderHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    fireEvent.click(screen.getByRole("link", { name: "Dashboard" }));
    expect(
      screen.getByRole("dialog", { name: "Discard invoice changes?" }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Stay on this page" }));
    expect(
      screen.queryByRole("dialog", { name: "Discard invoice changes?" }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: "Dashboard" }));
    expect(
      screen.getByRole("dialog", { name: "Discard invoice changes?" }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Discard changes" }));
    expect(
      screen.getByRole("heading", { name: "Dashboard destination" }),
    ).toBeVisible();
  });

  it("does not guard non-navigation, hash-only, external, or same-route clicks", () => {
    render(<InvoiceBuilderHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Add line" }));

    document.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    fireEvent.click(
      screen.getByRole("link", { name: "Jump to invoice lines" }),
    );
    fireEvent.click(screen.getByRole("link", { name: "External link" }));
    fireEvent.click(screen.getByRole("link", { name: "Current route" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("warns before unload while dirty and saves a valid draft locally", () => {
    render(<InvoiceBuilderHarness />);
    fillValidLine();

    const beforeUnload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(beforeUnload);
    expect(beforeUnload.defaultPrevented).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(screen.getByRole("status")).toHaveTextContent(
      "Draft saved in this prototype session.",
    );
    const cleanBeforeUnload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(cleanBeforeUnload);
    expect(cleanBeforeUnload.defaultPrevented).toBe(false);
  });
});
