import { ApiError } from "../../shared/api/httpClient";
import type {
  FinancialYear,
  FinancialYearInput,
} from "./financialYearsDataSource";

const years: FinancialYear[] = [
  {
    id: "fake-fy-1",
    name: "2026-27",
    start_date: "2026-04-01",
    end_date: "2027-03-31",
    status: "open",
    is_current: true,
  },
];

export function listMockFinancialYears(): FinancialYear[] {
  return years.map((year) => ({ ...year }));
}

export function createMockFinancialYear(
  input: FinancialYearInput,
): FinancialYear {
  const legalEntityId = input.legal_entity_id ?? null;
  const overlaps = years.some(
    (year) =>
      (year.legal_entity_id ?? null) === legalEntityId &&
      input.start_date <= year.end_date &&
      input.end_date >= year.start_date,
  );
  if (overlaps) {
    throw new ApiError({
      status: 422,
      message: "Financial years cannot overlap for the same legal entity.",
      errors: {
        start_date: ["The dates overlap an existing financial year."],
      },
    });
  }

  if (input.is_current) {
    years.forEach((year) => {
      year.is_current = false;
    });
  }
  const created: FinancialYear = {
    ...input,
    id: `fake-fy-${years.length + 1}`,
    legal_entity_id: legalEntityId,
    is_current: input.is_current,
  };
  years.push(created);
  return { ...created };
}
