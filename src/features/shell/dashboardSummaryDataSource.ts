import { z } from "zod";
import { ApiError, apiRequest } from "../../shared/api/httpClient";

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const moneySchema = z.string().regex(/^-?\d+(?:\.\d+)?$/);
const countSchema = z.number().int().nonnegative();
const reasonSchema = z.enum([
  "permission_required",
  "not_supported",
  "no_data_in_period",
  "currency_mixed",
  "forbidden_scope",
  "zero_baseline",
  "negative_baseline",
]);
const comparisonSchema = z
  .object({
    available: z.boolean(),
    value: z.unknown().nullable().optional(),
    reason: reasonSchema.optional(),
  })
  .passthrough();

function metricSchema<T extends z.ZodType>(valueSchema: T) {
  return z.union([
    z
      .object({
        available: z.literal(true),
        value: valueSchema,
      })
      .passthrough(),
    z
      .object({
        available: z.literal(false),
        value: z.null(),
        reason: reasonSchema,
      })
      .passthrough(),
  ]);
}

const amountValueSchema = z
  .object({
    amount: moneySchema,
    comparison: comparisonSchema.optional(),
  })
  .passthrough();

const agingRowSchema = z
  .object({
    bucket: z.enum(["current", "1_30", "31_60", "61_90", "over_90"]),
    invoice_count: countSchema,
    amount: moneySchema,
  })
  .passthrough();

const revenueTrendRowSchema = z
  .object({
    period_start: dateSchema,
    period_end: dateSchema,
    billed_sales: z
      .object({
        amount: moneySchema,
      })
      .passthrough(),
  })
  .passthrough();

const collectionsTrendRowSchema = z
  .object({
    period_start: dateSchema,
    period_end: dateSchema,
    collections: z
      .object({
        amount: moneySchema,
      })
      .passthrough(),
  })
  .passthrough();

const customerIdSchema = z.union([z.string(), z.number()]).transform(String);
const topCustomerFieldsSchema = z
  .object({
    name: z.string(),
    outstanding_amount: moneySchema,
    rank: countSchema,
    invoice_count: countSchema.optional(),
  })
  .passthrough();

const topCustomerSchema = z.union([
  topCustomerFieldsSchema.extend({ party_id: customerIdSchema }),
  topCustomerFieldsSchema
    .extend({ customer_id: customerIdSchema })
    .transform(({ customer_id, ...customer }) => ({
      ...customer,
      party_id: customer_id,
    })),
]);

const dashboardTopCustomerSchema = z
  .object({
    rank: countSchema,
    customer_id: customerIdSchema,
    name: z.string(),
    invoice_count: countSchema,
    revenue: moneySchema,
    invoice_total: moneySchema,
    invoice_paid_amount: moneySchema,
    outstanding_amount: moneySchema,
    overdue_amount: moneySchema,
    payment_count: countSchema,
    payment_total: moneySchema,
  })
  .passthrough()
  .transform(({ customer_id, ...customer }) => ({
    ...customer,
    party_id: customer_id,
  }));

const cashFlowValueSchema = z
  .object({
    amount: moneySchema,
    comparison: z.unknown().optional(),
    basis: z.string().optional(),
  })
  .passthrough();

const activityValueSchema = z.union([
  z.string(),
  z.number(),
  z.record(z.string(), z.unknown()),
]);

const recentActivityEventSchema = z
  .object({
    id: z.union([z.string(), z.number()]).optional(),
    type: z.string().optional(),
    title: z.string().optional(),
    description: z.string().optional(),
    label: z.string().nullable().optional(),
    action: z.string().nullable().optional(),
    event_type: z.string().nullable().optional(),
    actor: activityValueSchema.nullable().optional(),
    subject: activityValueSchema.nullable().optional(),
    reference: activityValueSchema.nullable().optional(),
    entity: activityValueSchema.nullable().optional(),
    related_entity: activityValueSchema.nullable().optional(),
    amount: activityValueSchema.nullable().optional(),
    timestamp: z.string().nullable().optional(),
    event_at: z.string().nullable().optional(),
    occurred_at: z.string().nullable().optional(),
    source_type: z.string().nullable().optional(),
    source_id: activityValueSchema.nullable().optional(),
    outcome: z.string().nullable().optional(),
  })
  .passthrough();

const summaryMetricSchemas = {
  billed_sales: metricSchema(amountValueSchema),
  tax_collected: metricSchema(
    z
      .object({
        cgst: moneySchema,
        sgst: moneySchema,
        igst: moneySchema,
        cess: moneySchema,
        comparison: comparisonSchema.optional(),
      })
      .passthrough(),
  ),
  total_invoiced: metricSchema(amountValueSchema),
  collections: metricSchema(amountValueSchema),
  customer_advances: metricSchema(amountValueSchema),
  customer_credits: metricSchema(
    z
      .object({
        amount: moneySchema,
        basis: z.string().optional(),
        comparison: comparisonSchema.optional(),
      })
      .passthrough(),
  ),
  receivables: metricSchema(
    z
      .object({
        amount: moneySchema,
        invoice_count: countSchema,
        comparison: comparisonSchema.optional(),
      })
      .passthrough(),
  ),
  payables: metricSchema(
    z
      .object({
        amount: moneySchema,
        invoice_count: countSchema,
        comparison: comparisonSchema.optional(),
      })
      .passthrough(),
  ),
  overdue_receivables: metricSchema(
    z
      .object({
        amount: moneySchema,
        invoice_count: countSchema,
        due_date_rule: z.string().optional(),
        comparison: comparisonSchema.optional(),
      })
      .passthrough(),
  ),
  receivables_no_due_date: metricSchema(
    z
      .object({
        amount: moneySchema,
        invoice_count: countSchema,
      })
      .passthrough(),
  ),
  cash_position: metricSchema(amountValueSchema),
  estimated_gst_liability: metricSchema(
    z
      .object({
        amount: moneySchema,
        basis: z.string(),
        as_of_date: dateSchema,
        comparison: comparisonSchema.optional(),
      })
      .passthrough(),
  ),
  draft_invoices: metricSchema(
    z
      .object({
        invoice_count: countSchema,
        amount: moneySchema,
        comparison: comparisonSchema.optional(),
      })
      .passthrough(),
  ),
  receivables_aging: metricSchema(z.array(agingRowSchema)),
  payables_aging: metricSchema(z.array(agingRowSchema)),
  revenue_trend: metricSchema(z.array(revenueTrendRowSchema)),
  collections_trend: metricSchema(z.array(collectionsTrendRowSchema)),
  top_customers: metricSchema(z.array(topCustomerSchema)),
  pending_approvals: metricSchema(
    z
      .object({
        count: countSchema,
        comparison: comparisonSchema.optional(),
      })
      .passthrough(),
  ),
  cash_flow: z.union([
    z
      .object({
        available: z.literal(true),
        value: cashFlowValueSchema,
        metric_type: z.literal("flow").optional(),
        currency: z.string().optional(),
        period: z
          .object({
            from_date: dateSchema,
            to_date: dateSchema,
          })
          .passthrough()
          .optional(),
      })
      .passthrough(),
    z
      .object({
        available: z.literal(false),
        value: z.null(),
        reason: reasonSchema,
      })
      .passthrough(),
  ]),
  attention_items: metricSchema(z.array(z.unknown())),
  reconciliation_exceptions: metricSchema(z.array(z.unknown())),
  compliance_items: metricSchema(z.array(z.unknown())),
};

const dashboardSummarySchema = z
  .object({
    as_of_date: dateSchema,
    period: z
      .object({
        from_date: dateSchema,
        to_date: dateSchema,
      })
      .passthrough(),
    legal_entity_id: z.union([z.string(), z.number()]).nullable().optional(),
    meta: z
      .object({
        company_id: z.union([z.string(), z.number()]).transform(String),
        currency: z.literal("INR"),
        timezone: z.string().nullable(),
        from_date: dateSchema,
        to_date: dateSchema,
        as_of_date: dateSchema,
        financial_year_id: z
          .union([z.string(), z.number()])
          .transform(String)
          .nullable(),
        financial_year: z
          .object({
            id: z.union([z.string(), z.number()]).transform(String).optional(),
            name: z.string().optional(),
            start_date: dateSchema.optional(),
            end_date: dateSchema.optional(),
          })
          .passthrough()
          .nullable()
          .optional(),
        generated_at: z.string().datetime({ offset: true }),
      })
      .passthrough(),
    metrics: z.object(summaryMetricSchemas).passthrough(),
  })
  .passthrough();

export type DashboardSummary = z.infer<typeof dashboardSummarySchema>;
export type DashboardSummaryMetrics = DashboardSummary["metrics"];
export type DashboardRecentActivityEvent = z.infer<
  typeof recentActivityEventSchema
>;

const recentActivityResponseSchema = z
  .object({
    data: z.array(recentActivityEventSchema),
    meta: z
      .object({
        limit: z.number().optional(),
        generated_at: z.string().datetime({ offset: true }).optional(),
      })
      .passthrough(),
  })
  .passthrough();

export type RecentActivityResponse = z.infer<
  typeof recentActivityResponseSchema
>;

const dashboardTopCustomersResponseSchema = z
  .object({
    period: z
      .object({
        from_date: dateSchema,
        to_date: dateSchema,
      })
      .passthrough(),
    as_of_date: dateSchema,
    sort_by: z.literal("revenue"),
    currency: z.string(),
    data: z.array(dashboardTopCustomerSchema),
  })
  .passthrough();

export type DashboardTopCustomer = z.infer<typeof dashboardTopCustomerSchema>;
export type DashboardTopCustomersResponse = z.infer<
  typeof dashboardTopCustomersResponseSchema
>;

export type DashboardSummaryFilters = {
  from_date?: string;
  to_date?: string;
  as_of_date?: string;
  financial_year_id?: string;
  include_all_financial_years?: boolean;
  legal_entity_id?: string;
};

export type DashboardTopCustomersFilters = {
  from_date?: string;
  to_date?: string;
  as_of_date?: string;
};

function contractError(invalidPaths: string[] = []): ApiError {
  const detail = invalidPaths.length
    ? ` Invalid fields: ${invalidPaths.join(", ")}.`
    : "";
  return new ApiError({
    status: 502,
    kind: "contract",
    message: `The server response does not match the dashboard contract.${detail}`,
  });
}

export async function getRecentActivity(
  companyId: string,
  limit = 10,
  signal?: AbortSignal,
): Promise<RecentActivityResponse> {
  const response = await apiRequest<unknown>(
    `/api/v1/dashboard/recent-activity?limit=${encodeURIComponent(String(limit))}`,
    {
      scope: "company",
      companyId,
      signal,
    },
  );
  const parsed = recentActivityResponseSchema.safeParse(response);
  if (!parsed.success) {
    const invalidPaths = [
      ...new Set(
        parsed.error.issues
          .slice(0, 8)
          .map((issue) =>
            issue.path.length ? issue.path.map(String).join(".") : "response",
          ),
      ),
    ];
    throw contractError(invalidPaths);
  }
  return parsed.data;
}

export async function getDashboardTopCustomers(
  companyId: string,
  filters: DashboardTopCustomersFilters,
  signal?: AbortSignal,
): Promise<DashboardTopCustomersResponse> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined) query.set(key, value);
  }
  const suffix = query.size > 0 ? `?${query}` : "";
  const response = await apiRequest<unknown>(
    `/api/v1/dashboard/top-customers${suffix}`,
    {
      scope: "company",
      companyId,
      signal,
    },
  );
  const parsed = dashboardTopCustomersResponseSchema.safeParse(response);
  if (!parsed.success) {
    const invalidPaths = [
      ...new Set(
        parsed.error.issues
          .slice(0, 8)
          .map((issue) =>
            issue.path.length ? issue.path.map(String).join(".") : "response",
          ),
      ),
    ];
    throw contractError(invalidPaths);
  }
  return parsed.data;
}

export async function getDashboardSummary(
  companyId: string,
  filters: DashboardSummaryFilters = {},
  signal?: AbortSignal,
): Promise<DashboardSummary> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined) query.set(key, String(value));
  }
  const suffix = query.size > 0 ? `?${query}` : "";
  const response = await apiRequest<unknown>(
    `/api/v1/dashboard/summary${suffix}`,
    {
      scope: "company",
      companyId,
      signal,
    },
  );
  const parsed = dashboardSummarySchema.safeParse(response);
  if (!parsed.success) {
    const invalidPaths = [
      ...new Set(
        parsed.error.issues
          .slice(0, 8)
          .map((issue) =>
            issue.path.length ? issue.path.map(String).join(".") : "response",
          ),
      ),
    ];
    throw contractError(invalidPaths);
  }
  if (parsed.data.meta.company_id !== companyId)
    throw contractError(["meta.company_id"]);
  return parsed.data;
}
