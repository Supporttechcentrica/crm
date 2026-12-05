import { useEffect, useState, type FormEvent } from "react";
import { ApiError, isAbortError } from "../../shared/api/httpClient";
import { can, type Permission } from "../../shared/permissions";
import {
  RealPaymentDataSource,
  type DepositAccount,
  type PaymentMethod,
} from "../payments/paymentDataSource";

type Props = {
  companyId: string;
  permissions: Permission[];
};

function errorText(error: unknown): string {
  if (error instanceof ApiError) {
    const requestId = error.requestId ? ` Request ID: ${error.requestId}` : "";
    return `${error.message}${requestId}`;
  }
  return error instanceof Error
    ? error.message
    : "The request could not be completed.";
}

function accountLabel(account: DepositAccount): string {
  return account.code ? `${account.code} — ${account.name}` : account.name;
}

function methodName(method: PaymentMethod): string {
  return method.name?.trim() || method.display_name?.trim() || method.value;
}

export function DepositAccountSetup({ companyId, permissions }: Props) {
  const canViewAccounts =
    can("accounting.view", permissions) ||
    can("accounting.manage", permissions);
  const canManageAccounts = can("accounting.manage", permissions);
  const canViewMethods =
    can("payment.view", permissions) || can("payment.manage", permissions);
  const canManageMethods = can("payment.manage", permissions);
  const sessionToken = sessionStorage.getItem("finance-crm:token");
  const [accounts, setAccounts] = useState<DepositAccount[]>([]);
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [methodsLoading, setMethodsLoading] = useState(false);
  const [accountError, setAccountError] = useState("");
  const [methodError, setMethodError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [accountCode, setAccountCode] = useState("");
  const [accountName, setAccountName] = useState("");
  const [creating, setCreating] = useState(false);
  const [savingMethodId, setSavingMethodId] = useState<string | null>(null);

  useEffect(() => {
    if (!companyId || !sessionToken) return undefined;
    const controller = new AbortController();
    queueMicrotask(() => {
      if (
        controller.signal.aborted ||
        sessionStorage.getItem("finance-crm:token") !== sessionToken
      ) {
        return;
      }

      const source = new RealPaymentDataSource();
      setAccounts([]);
      setMethods([]);

      if (canViewAccounts) {
        setAccountsLoading(true);
        setAccountError("");
        void source
          .depositAccounts(companyId, controller.signal)
          .then((rows) => {
            if (!controller.signal.aborted) setAccounts(rows);
          })
          .catch((error: unknown) => {
            if (!controller.signal.aborted && !isAbortError(error)) {
              setAccountError(errorText(error));
            }
          })
          .finally(() => {
            if (!controller.signal.aborted) setAccountsLoading(false);
          });
      } else {
        setAccounts([]);
        setAccountsLoading(false);
      }

      if (canViewMethods) {
        setMethodsLoading(true);
        setMethodError("");
        void source
          .paymentMethods(companyId, controller.signal)
          .then((rows) => {
            if (!controller.signal.aborted) setMethods(rows);
          })
          .catch((error: unknown) => {
            if (!controller.signal.aborted && !isAbortError(error)) {
              setMethodError(errorText(error));
            }
          })
          .finally(() => {
            if (!controller.signal.aborted) setMethodsLoading(false);
          });
      } else {
        setMethods([]);
        setMethodsLoading(false);
      }
    });

    return () => controller.abort();
  }, [canViewAccounts, canViewMethods, companyId, loadAttempt, sessionToken]);

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setActionError("");
    setNotice("");
    const code = accountCode.trim();
    const name = accountName.trim();
    if (!code || !name) {
      setActionError("Enter both an account code and account name.");
      return;
    }

    setCreating(true);
    try {
      await new RealPaymentDataSource().createPaymentAccount(companyId, {
        code,
        name,
      });
      setAccountCode("");
      setAccountName("");
      setNotice("Eligible deposit account created.");
      setLoadAttempt((attempt) => attempt + 1);
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setCreating(false);
    }
  }

  async function setMethodAccount(method: PaymentMethod, accountId: string) {
    const methodId = method.id;
    const selectedAccount = accounts.find(
      (account) => String(account.id) === accountId,
    );
    const numericAccountId = Number(selectedAccount?.id);
    if (
      methodId === undefined ||
      !selectedAccount ||
      !Number.isSafeInteger(numericAccountId) ||
      numericAccountId <= 0
    ) {
      setActionError("Select a valid method and deposit account.");
      return;
    }

    setActionError("");
    setNotice("");
    setSavingMethodId(String(methodId));
    try {
      await new RealPaymentDataSource().updatePaymentMethodDepositAccount(
        companyId,
        methodId,
        numericAccountId,
      );
      setNotice(`Default account saved for ${methodName(method)}.`);
      setLoadAttempt((attempt) => attempt + 1);
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setSavingMethodId(null);
    }
  }

  return (
    <section className="panel master-form deposit-account-setup">
      <div className="company-settings-section-heading">
        <div>
          <span className="company-settings-section-kicker">
            Accounts &amp; payment routing
          </span>
          <h2>Receipt deposit accounts</h2>
          <p>
            Create eligible cash or bank ledger accounts, then set the suggested
            account for each payment method.
          </p>
        </div>
      </div>

      {actionError ? (
        <p className="notice-box" role="alert">
          {actionError}
        </p>
      ) : null}
      {notice ? (
        <p className="notice-box" role="status">
          {notice}
        </p>
      ) : null}

      {canManageAccounts ? (
        <form className="deposit-account-create" onSubmit={createAccount}>
          <h3>Create a cash or bank ledger</h3>
          <div className="form-grid">
            <label className="company-settings-field">
              <span>Account code</span>
              <input
                value={accountCode}
                onChange={(event) => setAccountCode(event.target.value)}
                required
                disabled={creating}
                autoComplete="off"
              />
            </label>
            <label className="company-settings-field">
              <span>Account name</span>
              <input
                value={accountName}
                onChange={(event) => setAccountName(event.target.value)}
                required
                disabled={creating}
                autoComplete="off"
              />
            </label>
          </div>
          <p className="deposit-account-setup-hint">
            This creates an active asset account marked as eligible for
            payments. Account codes must be unique within the company.
          </p>
          <div className="form-actions">
            <button
              type="submit"
              className="primary-button"
              disabled={creating}
            >
              {creating ? "Creating…" : "Create deposit account"}
            </button>
          </div>
        </form>
      ) : null}

      {canViewAccounts ? (
        <div className="deposit-account-list">
          <h3>Eligible accounts</h3>
          {accountsLoading ? (
            <p role="status">Loading eligible accounts…</p>
          ) : accountError ? (
            <p role="alert">Could not load eligible accounts: {accountError}</p>
          ) : accounts.length === 0 ? (
            <p role="status">
              No eligible accounts yet.{" "}
              {canManageAccounts
                ? "Create a cash or bank ledger above."
                : "Ask an accounting administrator to create one."}
            </p>
          ) : (
            <ul>
              {accounts.map((account) => (
                <li key={account.id}>{accountLabel(account)}</li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {canManageMethods ? (
        <div className="deposit-account-methods">
          <h3>Payment method defaults</h3>
          {!canViewAccounts ? (
            <p role="alert">
              Accounting view permission is required to assign deposit accounts.
            </p>
          ) : methodsLoading ? (
            <p role="status">Loading payment methods…</p>
          ) : methodError ? (
            <p role="alert">Could not load payment methods: {methodError}</p>
          ) : methods.length === 0 ? (
            <p role="status">No active payment methods are available.</p>
          ) : (
            <div className="deposit-account-method-list">
              {methods.map((method) => {
                const methodId =
                  method.id === undefined ? "" : String(method.id);
                const configuredAccountId =
                  method.deposit_account_id ?? method.deposit_account?.id;
                const value =
                  configuredAccountId === null ||
                  configuredAccountId === undefined
                    ? ""
                    : String(configuredAccountId);
                return (
                  <label
                    className="deposit-account-method-row"
                    key={methodId || method.value}
                  >
                    <span>{methodName(method)}</span>
                    <select
                      aria-label={`Default deposit account for ${methodName(method)}`}
                      value={value}
                      disabled={
                        !methodId ||
                        methodsLoading ||
                        accountsLoading ||
                        accounts.length === 0 ||
                        savingMethodId !== null
                      }
                      onChange={(event) =>
                        void setMethodAccount(method, event.target.value)
                      }
                    >
                      <option value="" disabled>
                        {value
                          ? "Configured account unavailable"
                          : "Choose an account"}
                      </option>
                      {accounts.map((account) => (
                        <option key={account.id} value={String(account.id)}>
                          {accountLabel(account)}
                        </option>
                      ))}
                    </select>
                    {!methodId ? (
                      <small role="alert">
                        The API did not return this method&apos;s ID, so it
                        cannot be updated.
                      </small>
                    ) : null}
                  </label>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {canManageMethods && methodError ? (
        <button
          type="button"
          className="secondary-button"
          onClick={() => setLoadAttempt((attempt) => attempt + 1)}
        >
          Retry payment methods
        </button>
      ) : null}
      {canViewAccounts && accountError ? (
        <button
          type="button"
          className="secondary-button"
          onClick={() => setLoadAttempt((attempt) => attempt + 1)}
        >
          Retry eligible accounts
        </button>
      ) : null}
    </section>
  );
}
