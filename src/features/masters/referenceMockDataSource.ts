import type {
  HsnSacCode,
  HsnSacInput,
  ReferenceDataSource,
  ReferencePage,
  ReferencePageParams,
  ReferenceUnit,
  TaxRate,
  TaxRateInput,
  UnitInput,
} from "./referenceDataSource";

const initialUnits: ReferenceUnit[] = [
  {
    id: "mock-unit-1",
    code: "PCS",
    name: "Pieces",
    symbol: "pc",
    is_active: true,
  },
  {
    id: "mock-unit-2",
    code: "HOUR",
    name: "Hour",
    symbol: "hr",
    is_active: true,
  },
];
const initialCodes: HsnSacCode[] = [
  {
    id: "mock-code-1",
    code: "8471",
    type: "hsn",
    description: "Sample goods",
    is_active: true,
  },
  {
    id: "mock-code-2",
    code: "998314",
    type: "sac",
    description: "Sample services",
    is_active: true,
  },
];
const initialRates: TaxRate[] = [
  {
    id: "mock-rate-1",
    name: "GST 18%",
    type: "gst",
    rate: "18",
    is_active: true,
  },
];

let units = initialUnits.map((item) => ({ ...item }));
let codes = initialCodes.map((item) => ({ ...item }));
let rates = initialRates.map((item) => ({ ...item }));
let nextId = 3;

export function resetReferenceMockData(): void {
  units = initialUnits.map((item) => ({ ...item }));
  codes = initialCodes.map((item) => ({ ...item }));
  rates = initialRates.map((item) => ({ ...item }));
  nextId = 3;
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
  async listUnits(
    _companyId: string,
    params: ReferencePageParams,
  ): Promise<ReferencePage<ReferenceUnit>> {
    return page(units, params);
  }

  async listHsnSacCodes(
    _companyId: string,
    params: ReferencePageParams,
  ): Promise<ReferencePage<HsnSacCode>> {
    return page(codes, params);
  }

  async listTaxRates(
    _companyId: string,
    params: ReferencePageParams,
  ): Promise<ReferencePage<TaxRate>> {
    return page(rates, params);
  }

  async createUnit(_companyId: string, input: UnitInput) {
    return upsert(
      units,
      undefined,
      { ...input, is_active: input.is_active ?? true },
      "unit",
    );
  }

  async updateUnit(_companyId: string, id: string, input: UnitInput) {
    return upsert(
      units,
      id,
      { ...input, is_active: input.is_active ?? true },
      "unit",
    );
  }

  async archiveUnit(_companyId: string, id: string) {
    const record = requireRecord(units, id);
    record.is_active = false;
  }

  async restoreUnit(_companyId: string, id: string) {
    const record = requireRecord(units, id);
    record.is_active = true;
    return record;
  }

  async createHsnSacCode(_companyId: string, input: HsnSacInput) {
    return upsert(
      codes,
      undefined,
      { ...input, is_active: input.is_active ?? true },
      "code",
    );
  }

  async updateHsnSacCode(_companyId: string, id: string, input: HsnSacInput) {
    return upsert(
      codes,
      id,
      { ...input, is_active: input.is_active ?? true },
      "code",
    );
  }

  async archiveHsnSacCode(_companyId: string, id: string) {
    const record = requireRecord(codes, id);
    record.is_active = false;
  }

  async restoreHsnSacCode(_companyId: string, id: string) {
    const record = requireRecord(codes, id);
    record.is_active = true;
    return record;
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
