import { z } from "zod";
import { ApiError, apiRequest } from "../../shared/api/httpClient";

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const amountSchema = z.string().regex(/^-?\d+(?:\.\d+)?$/);
const countSchema = z.number().int().nonnegative();

const tdsTcsInsightsSchema = z
  .object({
    period: z
      .object({
        from_date: dateSchema,
        to_date: dateSchema,
      })
      .passthrough(),
    currency: z.string(),
    data: z
      .object({
        tds: z
          .object({
            upfront: z
              .object({
                amount: amountSchema,
                invoice_count: countSchema,
              })
              .passthrough(),
            post_issue_adjustments: z
              .object({
                amount: amountSchema,
                adjustment_count: countSchema,
                invoice_count: countSchema,
              })
              .passthrough(),
            total_amount: amountSchema,
          })
          .passthrough(),
        tcs: z
          .object({
            amount: amountSchema,
            invoice_count: countSchema,
          })
          .passthrough(),
      })
      .passthrough(),
  })
  .passthrough();

export type TdsTcsInsights = z.infer<typeof tdsTcsInsightsSchema>;

export async function getTdsTcsInsights(
  companyId: string,
  fromDate: string,
  toDate: string,
  signal?: AbortSignal,
): Promise<TdsTcsInsights> {
  const query = new URLSearchParams({
    from_date: fromDate,
    to_date: toDate,
  });
  const response = await apiRequest<unknown>(
    `/api/v1/dashboard/tds-tcs-insights?${query}`,
    {
      scope: "company",
      companyId,
      signal,
    },
  );
  const parsed = tdsTcsInsightsSchema.safeParse(response);
  if (!parsed.success) {
    throw new ApiError({
      status: 502,
      kind: "contract",
      message: "The server returned malformed TDS/TCS insight data.",
    });
  }
  return parsed.data;
}
