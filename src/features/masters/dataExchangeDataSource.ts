import { z } from "zod";
import { apiDownload, apiUpload } from "../../shared/api/httpClient";
import type { ExchangeFormat, ExchangeKind } from "./dataExchangeLogic";

const importResultSchema = z.record(z.string(), z.unknown());
const importEnvelopeSchema = z.object({ data: z.unknown() });

export type DataExchangeImportResult = z.infer<typeof importResultSchema>;

export interface DataExchangeDataSource {
  exportFile(
    companyId: string,
    kind: ExchangeKind,
    format: ExchangeFormat,
    signal: AbortSignal,
  ): Promise<Blob>;
  importFile(
    companyId: string,
    kind: ExchangeKind,
    file: File,
    signal: AbortSignal,
  ): Promise<DataExchangeImportResult | null>;
}

export class DataExchangeContractError extends Error {
  readonly status = 502;
  readonly kind = "contract";

  constructor(message: string) {
    super(message);
    this.name = "DataExchangeContractError";
  }
}

export class RealDataExchangeDataSource implements DataExchangeDataSource {
  async exportFile(
    companyId: string,
    kind: ExchangeKind,
    format: ExchangeFormat,
    signal: AbortSignal,
  ): Promise<Blob> {
    return apiDownload(`/api/v1/data-exchange/export/${kind}.${format}`, {
      scope: "company",
      companyId,
      signal,
    });
  }

  async importFile(
    companyId: string,
    kind: ExchangeKind,
    file: File,
    signal: AbortSignal,
  ): Promise<DataExchangeImportResult | null> {
    const formData = new FormData();
    formData.append("file", file);
    const response = await apiUpload<unknown>(
      `/api/v1/data-exchange/import/${kind}`,
      formData,
      {
        scope: "company",
        companyId,
        signal,
      },
    );

    if (response === null || response === undefined) return null;
    const envelope = importEnvelopeSchema.safeParse(response);
    const candidate = envelope.success ? envelope.data.data : response;
    const result = importResultSchema.safeParse(candidate);
    if (!result.success) {
      throw new DataExchangeContractError(
        "The server returned a malformed import response.",
      );
    }
    return result.data;
  }
}

export async function getDataExchangeDataSource(): Promise<DataExchangeDataSource> {
  if (import.meta.env.DEV && import.meta.env.VITE_USE_MOCK_API === "true") {
    const modulePath = ["./dataExchange", "Mock", "DataSource"].join("");
    const module = await import(/* @vite-ignore */ modulePath);
    return new module.MockDataExchangeDataSource();
  }
  return new RealDataExchangeDataSource();
}
