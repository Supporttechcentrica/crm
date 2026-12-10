import { ApiError } from "../../shared/api/httpClient";
import { addMoney, compareMoney } from "../../shared/lib/money";
import { listMockFinancialYears } from "../admin/financialYearsMockData";
import type { JournalCreateInput, JournalUpdateInput } from "./journalLogic";
import type {
  JournalAccountsResult,
  JournalAccountCreateInput,
  JournalDataSource,
  JournalListParams,
  JournalPage,
  JournalPostResult,
  PartyJournalTransaction,
} from "./journalDataSource";
import type {
  JournalAccount,
  JournalDetail,
  JournalDocument,
  JournalFinancialYear,
} from "./journalSchemas";
import { journalDocumentFileError } from "./journalDocuments";

const initialMockAccounts: JournalAccount[] = [
  {
    id: "fake-account-cash",
    code: "1001",
    name: "Sample Cash",
    type: "asset",
    is_active: true,
    is_group: false,
  },
  {
    id: "fake-account-income",
    code: "4001",
    name: "Sample Income",
    type: "income",
    is_active: true,
    is_group: false,
  },
];
let mockAccounts = initialMockAccounts.map((account) => ({ ...account }));

const mockYears = (): JournalFinancialYear[] =>
  listMockFinancialYears().map((year) => ({
    id: year.id,
    name: year.name,
    start_date: year.start_date,
    end_date: year.end_date,
    status: year.status,
    is_current: year.is_current,
  }));

const initialJournals: JournalDetail[] = [
  {
    id: "fake-journal-draft",
    financial_year_id: "fake-fy-1",
    document_type: "journal",
    document_number: null,
    entry_date: "2026-04-02T00:00:00.000Z",
    name: "Sample journal",
    reference: "Draft reference",
    narration: "Sample draft journal",
    status: "draft",
    total_debit: "100.00",
    total_credit: "90.00",
    created_by: "fake-user",
    created_at: "2026-04-02T09:00:00.000Z",
    financial_year: mockYears()[0],
    creator: { name: "Finance user" },
    lines: [
      {
        id: "fake-journal-line-1",
        line_number: 1,
        account_id: mockAccounts[0].id,
        description: "Cash received",
        debit: "100.00",
        credit: "0.00",
        account: mockAccounts[0],
      },
      {
        id: "fake-journal-line-2",
        line_number: 2,
        account_id: mockAccounts[1].id,
        description: null,
        debit: "0.00",
        credit: "90.00",
        account: mockAccounts[1],
      },
    ],
  },
];

let journals = initialJournals.map(cloneJournal);

function cloneJournal(journal: JournalDetail): JournalDetail {
  return {
    ...journal,
    documents: journal.documents?.map((document) => ({ ...document })),
    financial_year: journal.financial_year
      ? { ...journal.financial_year }
      : undefined,
    creator: journal.creator ? { ...journal.creator } : undefined,
    poster: journal.poster ? { ...journal.poster } : undefined,
    lines: journal.lines.map((line) => ({
      ...line,
      account: line.account ? { ...line.account } : undefined,
    })),
  };
}

function missingJournal(): ApiError {
  return new ApiError({
    status: 404,
    message: "The journal voucher could not be found.",
  });
}

function makeJournal(
  id: string,
  input: JournalCreateInput | JournalUpdateInput,
  previous?: JournalDetail,
): JournalDetail {
  const financialYearId =
    "financial_year_id" in input
      ? input.financial_year_id
      : (previous?.financial_year_id ?? "");
  const year =
    mockYears().find((item) => item.id === financialYearId) ??
    previous?.financial_year;
  const lines = input.lines.map((line, index) => {
    const account = mockAccounts.find(
      (candidate) => candidate.id === line.account_id,
    );
    return {
      id: previous?.lines[index]?.id ?? `fake-journal-line-${index + 1}`,
      line_number: index + 1,
      account_id: line.account_id,
      party_id: line.party_id ?? null,
      description: line.description ?? null,
      debit: line.debit,
      credit: line.credit,
      account,
    };
  });
  return {
    id,
    financial_year_id: financialYearId,
    document_type: "journal",
    document_number: previous?.document_number ?? null,
    entry_date: `${input.entry_date}T00:00:00.000Z`,
    name: input.name,
    payment_method: input.payment_method ?? null,
    reference: input.reference ?? null,
    narration: input.narration,
    status: previous?.status ?? "draft",
    total_debit: addMoney(...lines.map((line) => line.debit)),
    total_credit: addMoney(...lines.map((line) => line.credit)),
    created_by: previous?.created_by ?? "fake-user",
    posted_by: previous?.posted_by ?? null,
    created_at: previous?.created_at ?? new Date().toISOString(),
    posted_at: previous?.posted_at ?? null,
    financial_year: year,
    creator: previous?.creator ?? { name: "Finance user" },
    poster: previous?.poster,
    lines,
  };
}

export function resetJournalMockData(): void {
  mockAccounts = initialMockAccounts.map((account) => ({ ...account }));
  journals = initialJournals.map(cloneJournal);
}

export class MockJournalDataSource implements JournalDataSource {
  async list(
    _companyId: string,
    params: JournalListParams,
  ): Promise<JournalPage> {
    const from = (params.page - 1) * params.per_page;
    const name = params.name?.trim().toLowerCase();
    const rows = journals.filter((journal) => {
      if (name && !(journal.name ?? "").toLowerCase().includes(name)) {
        return false;
      }
      if (
        params.financial_year_id &&
        journal.financial_year_id !== params.financial_year_id
      ) {
        return false;
      }
      if (params.status && journal.status !== params.status) return false;
      const date = journal.entry_date.slice(0, 10);
      if (params.from_date && date < params.from_date) return false;
      if (params.to_date && date > params.to_date) return false;
      return true;
    });
    const lastPage = Math.max(1, Math.ceil(rows.length / params.per_page));
    return {
      data: rows.slice(from, from + params.per_page).map(cloneJournal),
      current_page: params.page,
      last_page: lastPage,
      per_page: params.per_page,
      total: rows.length,
    };
  }

  async listPartyTransactions(
    _companyId: string,
    partyId: string,
    partyType: "customer" | "vendor",
  ): Promise<PartyJournalTransaction[]> {
    void _companyId;
    return journals
      .filter((journal) => journal.status === "posted")
      .filter((journal) =>
        journal.lines?.some(
          (line) =>
            line.party_id === partyId &&
            (line.party?.type === partyType || line.party?.type === "both"),
        ),
      )
      .map((journal) => ({
        id: journal.id,
        date: journal.entry_date,
        amount: journal.total_debit,
        reference_no: journal.document_number,
        description: journal.narration,
        status: journal.status,
        party_id: partyId,
      }));
  }

  async listAccounts(_companyId: string): Promise<JournalAccountsResult> {
    void _companyId;
    return {
      data: mockAccounts.map((account) => ({ ...account })),
      capped: false,
    };
  }

  async createAccount(
    _companyId: string,
    input: JournalAccountCreateInput,
  ): Promise<JournalAccount> {
    void _companyId;
    const account: JournalAccount = {
      id: `fake-account-${mockAccounts.length + 1}`,
      code: input.code,
      name: input.name,
      type: "asset",
      is_active: true,
      is_group: false,
    };
    mockAccounts.push(account);
    return { ...account };
  }

  async listOpenFinancialYears(
    _companyId: string,
  ): Promise<JournalFinancialYear[]> {
    void _companyId;
    return mockYears().filter((year) => year.status === "open");
  }

  async listFinancialYears(
    _companyId: string,
  ): Promise<JournalFinancialYear[]> {
    void _companyId;
    return mockYears();
  }

  async get(_companyId: string, id: string): Promise<JournalDetail> {
    const found = journals.find((journal) => journal.id === id);
    if (!found) throw missingJournal();
    return cloneJournal(found);
  }

  async create(
    _companyId: string,
    input: JournalCreateInput,
  ): Promise<JournalDetail> {
    const id = `fake-journal-${journals.length + 1}`;
    const created = makeJournal(id, input);
    journals = [created, ...journals];
    return cloneJournal(created);
  }

  async update(
    _companyId: string,
    id: string,
    input: JournalUpdateInput,
  ): Promise<JournalDetail> {
    const existing = journals.find((journal) => journal.id === id);
    if (!existing) throw missingJournal();
    if (existing.status !== "draft") {
      throw new ApiError({
        status: 409,
        message: "Issued vouchers cannot be changed.",
      });
    }
    const updated = makeJournal(
      id,
      { ...input, financial_year_id: existing.financial_year_id },
      existing,
    );
    journals = journals.map((journal) =>
      journal.id === id ? updated : journal,
    );
    return cloneJournal(updated);
  }

  async uploadDocument(
    _companyId: string,
    id: string,
    file: File,
    title?: string,
  ): Promise<void> {
    const journal = journals.find((item) => item.id === id);
    if (!journal) throw missingJournal();
    const fileError = journalDocumentFileError(file);
    if (fileError) {
      throw new ApiError({ status: 422, message: fileError });
    }
    const document: JournalDocument = {
      id: `fake-journal-document-${Date.now()}-${journal.documents?.length ?? 0}`,
      title: title?.trim() || null,
      file_name: file.name,
      mime_type: file.type,
      size: file.size,
      created_at: new Date().toISOString(),
    };
    journal.documents = [...(journal.documents ?? []), document];
  }

  async deleteDocument(_companyId: string, documentId: string): Promise<void> {
    const journal = journals.find((item) =>
      item.documents?.some((document) => document.id === documentId),
    );
    if (!journal) {
      throw new ApiError({
        status: 404,
        message: "The journal attachment could not be found.",
      });
    }
    journal.documents = journal.documents?.filter(
      (document) => document.id !== documentId,
    );
  }

  async listDocuments(
    _companyId: string,
    id: string,
  ): Promise<JournalDocument[]> {
    const journal = journals.find((item) => item.id === id);
    if (!journal) throw missingJournal();
    return journal.documents?.map((document) => ({ ...document })) ?? [];
  }

  async post(_companyId: string, id: string): Promise<JournalPostResult> {
    const existing = journals.find((journal) => journal.id === id);
    if (!existing) throw missingJournal();
    if (existing.status !== "draft") {
      throw new ApiError({
        status: 409,
        message: "This voucher has already been issued.",
      });
    }
    if (compareMoney(existing.total_debit, existing.total_credit) !== 0) {
      throw new ApiError({
        status: 422,
        message: "Total debits and credits must be equal before posting.",
      });
    }
    const posted: JournalDetail = {
      ...existing,
      status: "posted",
      document_number: `JV-MOCK-${journals.length + 1}`,
      posted_by: "fake-user",
      posted_at: new Date().toISOString(),
      poster: { name: "Finance user" },
    };
    journals = journals.map((journal) =>
      journal.id === id ? posted : journal,
    );
    return { responseStatus: 200, journal: cloneJournal(posted) };
  }

  async deleteDraft(_companyId: string, id: string): Promise<void> {
    const existing = journals.find((journal) => journal.id === id);
    if (!existing) throw missingJournal();
    if (existing.status !== "draft") {
      throw new ApiError({
        status: 409,
        message: "Issued vouchers cannot be deleted.",
      });
    }
    journals = journals.filter((journal) => journal.id !== id);
  }
}
