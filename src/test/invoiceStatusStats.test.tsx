import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useInvoiceStatusStats } from "../features/shell/useInvoiceStatusStats";

describe("invoice dashboard status counts", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  it("counts cancelled invoices from the explicit cancelled-status filter", async () => {
    sessionStorage.setItem("finance-crm:token", "test-token");
    const activeInvoice = {
      id: "active-1",
      document_type: "sales_invoice",
      status: "issued",
      document_date: "2026-11-20",
      party_id: "party-1",
    };
    const cancelledInvoice = {
      ...activeInvoice,
      id: "cancelled-1",
      status: "cancelled",
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), "https://finance.test");
      const data =
        url.searchParams.get("status") === "cancelled"
          ? [cancelledInvoice]
          : [activeInvoice];
      return new Response(JSON.stringify({ data, next_cursor: null }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() =>
      useInvoiceStatusStats(
        "company-1",
        "2026-11-27",
        "2026-11-01",
        "2026-11-30",
        true,
      ),
    );

    await waitFor(() =>
      expect(result.current.stats).toMatchObject({
        total: 2,
        cancelled: 1,
      }),
    );
    expect(
      fetchMock.mock.calls.some(([input]) => {
        const url = new URL(String(input), "https://finance.test");
        return (
          url.pathname === "/api/v1/invoices" &&
          url.searchParams.get("status") === "cancelled"
        );
      }),
    ).toBe(true);
  });
});
