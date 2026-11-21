import { apiRequest } from "../../shared/api/httpClient";

export type JournalLineInput = {
  account_id: string;
  debit: string;
  credit: string;
};

export type JournalInput = {
  financial_year_id: string;
  entry_date: string;
  reference?: string;
  narration?: string;
  lines: JournalLineInput[];
};

export function listAccounts(
  companyId: string,
  params: URLSearchParams,
  signal?: AbortSignal,
) {
  return apiRequest<unknown>(`/api/v1/accounts?${params}`, {
    scope: "company",
    companyId,
    signal,
  });
}

export function saveJournal(
  companyId: string,
  body: JournalInput,
  id?: string,
) {
  return apiRequest<unknown>(
    id ? `/api/v1/journals/${encodeURIComponent(id)}` : "/api/v1/journals",
    {
      scope: "company",
      companyId,
      method: id ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  );
}

export function postJournal(companyId: string, id: string) {
  return apiRequest<unknown>(
    `/api/v1/journals/${encodeURIComponent(id)}/post`,
    {
      scope: "company",
      companyId,
      method: "POST",
    },
  );
}

export function getTrialBalance(
  companyId: string,
  financialYearId: string,
  asOfDate: string,
) {
  const params = new URLSearchParams({
    financial_year_id: financialYearId,
    as_of_date: asOfDate,
    per_page: "100",
  });
  return apiRequest<unknown>(`/api/v1/accounting/trial-balance?${params}`, {
    scope: "company",
    companyId,
  });
}
