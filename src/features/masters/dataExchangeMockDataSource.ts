import type {
  DataExchangeDataSource,
  DataExchangeImportResult,
} from "./dataExchangeDataSource";
import type { ExchangeFormat, ExchangeKind } from "./dataExchangeLogic";

export class MockDataExchangeDataSource implements DataExchangeDataSource {
  async exportFile(
    _companyId: string,
    kind: ExchangeKind,
    format: ExchangeFormat,
    signal: AbortSignal,
  ): Promise<Blob> {
    if (signal.aborted) {
      throw new DOMException("The request was aborted.", "AbortError");
    }
    return new Blob([`${kind} mock export`], {
      type: format === "csv" ? "text/csv" : "application/octet-stream",
    });
  }

  async importFile(
    _companyId: string,
    _kind: ExchangeKind,
    file: File,
    signal: AbortSignal,
  ): Promise<DataExchangeImportResult | null> {
    if (signal.aborted) {
      throw new DOMException("The request was aborted.", "AbortError");
    }
    if (file.size === 0) {
      throw new Error("The selected file is empty.");
    }
    return { message: "Import completed" };
  }
}
