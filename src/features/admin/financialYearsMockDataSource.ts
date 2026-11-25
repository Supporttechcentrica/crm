import type {
  FinancialYearsDataSource,
  FinancialYear,
  FinancialYearInput,
} from "./financialYearsDataSource";
import {
  createMockFinancialYear,
  listMockFinancialYears,
} from "./financialYearsMockData";

export class MockFinancialYearsDataSource implements FinancialYearsDataSource {
  async list(
    companyId: string,
    signal?: AbortSignal,
  ): Promise<FinancialYear[]> {
    void companyId;
    void signal;
    return listMockFinancialYears();
  }

  async create(
    companyId: string,
    input: FinancialYearInput,
  ): Promise<FinancialYear> {
    void companyId;
    return createMockFinancialYear(input);
  }
}
