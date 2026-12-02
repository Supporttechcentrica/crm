import type {
  ReferenceDataSource,
  ReferencePage,
  ReferencePageParams,
  TaxRate,
  TaxRateInput,
} from "./referenceDataSource";

const initialRates: TaxRate[] = [
  {
    id: "mock-rate-1",
    name: "GST 18%",
    type: "gst",
    rate: "18",
    is_active: true,
  },
];

let rates = initialRates.map((item) => ({ ...item }));
let nextId = 2;

export function resetReferenceMockData(): void {
  rates = initialRates.map((item) => ({ ...item }));
  nextId = 2;
}

function page<T>(values: T[], params: ReferencePageParams): ReferencePage<T> {
  const lastPage = Math.max(1, Math.ceil(values.length / params.per_page));
  const currentPage = Math.min(params.page, lastPage);
  const start = (currentPage - 1) * params.per_page;
  return {
    data: values.slice(start, start + params.per_page),
    current_page: currentPage,
    last_page: lastPage,
    per_page: params.per_page,
    total: values.length,
  };
}

function requireRecord<T extends { id: string }>(values: T[], id: string): T {
  const record = values.find((item) => item.id === id);
  if (!record) throw new Error("404");
  return record;
}

function upsert<T extends { id: string }>(
  values: T[],
  id: string | undefined,
  input: Omit<T, "id">,
  prefix: string,
): T {
  if (id) {
    const index = values.findIndex((item) => item.id === id);
    if (index < 0) throw new Error("404");
    values[index] = { ...values[index], ...input };
    return values[index];
  }
  const record = { id: `mock-${prefix}-${nextId++}`, ...input } as T;
  values.unshift(record);
  return record;
}

export class MockReferenceDataSource implements ReferenceDataSource {
  async listTaxRates(
    _companyId: string,
    params: ReferencePageParams,
  ): Promise<ReferencePage<TaxRate>> {
    return page(rates, params);
  }

  async createTaxRate(_companyId: string, input: TaxRateInput) {
    return upsert(
      rates,
      undefined,
      {
        ...input,
        rate: String(input.rate),
        is_active: input.is_active ?? true,
      },
      "rate",
    );
  }

  async updateTaxRate(_companyId: string, id: string, input: TaxRateInput) {
    return upsert(
      rates,
      id,
      {
        ...input,
        rate: String(input.rate),
        is_active: input.is_active ?? true,
      },
      "rate",
    );
  }

  async archiveTaxRate(_companyId: string, id: string) {
    const record = requireRecord(rates, id);
    record.is_active = false;
  }

  async restoreTaxRate(_companyId: string, id: string) {
    const record = requireRecord(rates, id);
    record.is_active = true;
    return record;
  }
}
