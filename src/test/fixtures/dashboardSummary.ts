const comparisonUnavailable = {
  value: null,
  available: false,
  reason: "no_data_in_period",
};

const amountMetric = (amount: string) => ({
  value: { amount, comparison: comparisonUnavailable },
  available: true,
});

export function dashboardSummaryFixture(companyId = "company-1") {
  return {
    as_of_date: "2026-11-27",
    period: { from_date: "2026-11-01", to_date: "2026-11-27" },
    legal_entity_id: null,
    receivables: {
      outstanding_amount: "810.00",
      overdue_amount: "210.00",
      invoice_count: 2,
    },
    payables: {
      outstanding_amount: "350.00",
      overdue_amount: "0.00",
      invoice_count: 1,
    },
    cash_position: "2200.00",
    collections: { receipts: "500.00", payments: "0.00" },
    estimated_gst_liability: "90.00",
    pending_approvals: 2,
    meta: {
      company_id: companyId,
      currency: "INR",
      timezone: null,
      from_date: "2026-11-01",
      to_date: "2026-11-27",
      as_of_date: "2026-11-27",
      financial_year_id: "fy-2026",
      generated_at: "2026-11-27T08:00:00Z",
    },
    metrics: {
      billed_sales: amountMetric("1000.00"),
      tax_collected: {
        value: {
          cgst: "45.00",
          sgst: "45.00",
          igst: "0.00",
          cess: "0.00",
          comparison: comparisonUnavailable,
        },
        available: true,
      },
      total_invoiced: amountMetric("1090.00"),
      collections: amountMetric("500.00"),
      customer_advances: amountMetric("25.00"),
      customer_credits: {
        value: {
          amount: "20.00",
          basis: "Issued sales credit notes/returns by party.",
          comparison: comparisonUnavailable,
        },
        available: true,
      },
      receivables: {
        value: {
          amount: "810.00",
          invoice_count: 2,
          comparison: comparisonUnavailable,
        },
        available: true,
      },
      payables: {
        value: {
          amount: "350.00",
          invoice_count: 1,
          comparison: comparisonUnavailable,
        },
        available: true,
      },
      overdue_receivables: {
        value: {
          amount: "210.00",
          invoice_count: 1,
          due_date_rule: "Missing due dates use document date.",
          comparison: comparisonUnavailable,
        },
        available: true,
      },
      receivables_no_due_date: {
        value: { amount: "0.00", invoice_count: 0 },
        available: true,
      },
      cash_position: amountMetric("2200.00"),
      estimated_gst_liability: {
        value: {
          amount: "90.00",
          basis: "Estimate only.",
          as_of_date: "2026-11-27",
          comparison: comparisonUnavailable,
        },
        available: true,
      },
      draft_invoices: {
        value: {
          invoice_count: 3,
          amount: "1500.00",
          comparison: comparisonUnavailable,
        },
        available: true,
      },
      receivables_aging: {
        value: [
          { bucket: "current", invoice_count: 1, amount: "600.00" },
          { bucket: "1_30", invoice_count: 1, amount: "210.00" },
          { bucket: "31_60", invoice_count: 0, amount: "0.00" },
          { bucket: "61_90", invoice_count: 0, amount: "0.00" },
          { bucket: "over_90", invoice_count: 0, amount: "0.00" },
        ],
        available: true,
      },
      payables_aging: {
        value: [
          { bucket: "current", invoice_count: 1, amount: "350.00" },
          { bucket: "1_30", invoice_count: 0, amount: "0.00" },
          { bucket: "31_60", invoice_count: 0, amount: "0.00" },
          { bucket: "61_90", invoice_count: 0, amount: "0.00" },
          { bucket: "over_90", invoice_count: 0, amount: "0.00" },
        ],
        available: true,
      },
      revenue_trend: {
        value: [
          {
            period_start: "2026-11-01",
            period_end: "2026-11-07",
            billed_sales: { amount: "400.00" },
          },
          {
            period_start: "2026-11-08",
            period_end: "2026-11-14",
            billed_sales: { amount: "600.00" },
          },
        ],
        available: true,
      },
      collections_trend: {
        value: [
          {
            period_start: "2026-11-01",
            period_end: "2026-11-07",
            collections: { amount: "200.00" },
          },
          {
            period_start: "2026-11-08",
            period_end: "2026-11-14",
            collections: { amount: "300.00" },
          },
        ],
        available: true,
      },
      top_customers: {
        value: [
          {
            party_id: "party-1",
            name: "Acme Retail",
            outstanding_amount: "600.00",
            rank: 1,
          },
          {
            party_id: "party-2",
            name: "Northwind Traders",
            outstanding_amount: "210.00",
            rank: 2,
          },
        ],
        available: true,
      },
      pending_approvals: {
        value: { count: 2, comparison: comparisonUnavailable },
        available: true,
      },
      cash_flow: {
        value: null,
        available: false,
        reason: "not_supported",
      },
      attention_items: {
        value: null,
        available: false,
        reason: "not_supported",
      },
      recent_activity: {
        value: null,
        available: false,
        reason: "not_supported",
      },
      reconciliation_exceptions: {
        value: null,
        available: false,
        reason: "not_supported",
      },
      compliance_items: {
        value: null,
        available: false,
        reason: "not_supported",
      },
    },
  };
}
