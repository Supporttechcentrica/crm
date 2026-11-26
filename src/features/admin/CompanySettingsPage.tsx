import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { ApiError } from "../../shared/api/httpClient";
import { can, type Permission } from "../../shared/permissions";
import { getGstStates, type StateOption } from "../masters/partyDataSource";
import "../masters/masters.css";
import "./companySettings.css";
import {
  getCompanySettingsDataSource,
  type CompanyProfile,
  type CompanyProfileInput,
  type CompanySellerSettings,
  type CompanySellerSettingsUpdate,
} from "./companySettingsDataSource";
import {
  getCompanyDataSource,
  type CreateCompanyInput,
} from "../company/companyDataSource";
import { DepositAccountSetup } from "./DepositAccountSetup";

type Props = {
  permissions: Permission[];
  companyId: string;
  onCompanyUpdated: (company: CompanyProfile) => void;
  onCompanyCreated: (companyId: string) => Promise<void>;
};

type ProfileForm = Record<keyof CompanyProfileInput, string>;
type PaymentDetailsForm = Record<
  | "upi_id"
  | "bank_name"
  | "account_holder"
  | "account_number"
  | "ifsc"
  | "branch",
  string
>;
type CompanyCreateForm = {
  legal_name: string;
  trade_name: string;
  gstin: string;
  email: string;
  phone: string;
  address: string;
  state_code: string;
  postal_code: string;
  currency: string;
};
type CompanySettingsLoad = {
  key: string;
  profile?: CompanyProfile;
  states?: StateOption[];
  stateError?: string;
  error?: string;
};
const profileFields: Array<{
  key: keyof ProfileForm;
  label: string;
  required?: boolean;
}> = [
  { key: "legal_name", label: "Legal name", required: true },
  { key: "trade_name", label: "Company name / trade name" },
  { key: "gstin", label: "GSTIN" },
  { key: "pan", label: "PAN" },
  { key: "company_code", label: "Invoice company code" },
  { key: "website", label: "Website" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "address", label: "Address" },
  { key: "state_code", label: "State" },
  { key: "postal_code", label: "Postal code" },
  { key: "currency", label: "Currency" },
];
const paymentDetailsFields: Array<{
  key: keyof PaymentDetailsForm;
  label: string;
}> = [
  { key: "upi_id", label: "UPI ID" },
  { key: "bank_name", label: "Bank name" },
  { key: "account_holder", label: "Account holder" },
  { key: "account_number", label: "Account number" },
  { key: "ifsc", label: "IFSC" },
  { key: "branch", label: "Branch" },
];
const companyCreateFields: Array<{
  key: keyof CompanyCreateForm;
  label: string;
  required?: boolean;
}> = [
  { key: "legal_name", label: "Legal name", required: true },
  { key: "trade_name", label: "Company name / trade name" },
  { key: "gstin", label: "GSTIN" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "address", label: "Address" },
  { key: "state_code", label: "State" },
  { key: "postal_code", label: "Postal code" },
  { key: "currency", label: "Currency" },
];

function emptyProfile(): ProfileForm {
  return Object.fromEntries(
    profileFields.map(({ key }) => [key, ""]),
  ) as ProfileForm;
}

function toProfileForm(profile: CompanyProfile): ProfileForm {
  return Object.fromEntries(
    profileFields.map(({ key }) => [key, profile[key] ?? ""]),
  ) as ProfileForm;
}

function emptyPaymentDetailsForm(): PaymentDetailsForm {
  return Object.fromEntries(
    paymentDetailsFields.map(({ key }) => [key, ""]),
  ) as PaymentDetailsForm;
}

function toPaymentDetailsForm(
  settings: CompanySellerSettings,
): PaymentDetailsForm {
  return Object.fromEntries(
    paymentDetailsFields.map(({ key }) => [key, settings[key] ?? ""]),
  ) as PaymentDetailsForm;
}

function paymentDetailsInput(
  form: PaymentDetailsForm,
): CompanySellerSettingsUpdate {
  return {
    upi_id: form.upi_id.trim() || null,
    bank_name: form.bank_name.trim() || null,
    account_holder: form.account_holder.trim() || null,
    account_number: form.account_number.trim() || null,
    ifsc: form.ifsc.trim().toUpperCase() || null,
    branch: form.branch.trim() || null,
  };
}

function profileInput(form: ProfileForm): CompanyProfileInput {
  return Object.fromEntries(
    profileFields.map(({ key }) => [
      key,
      key === "legal_name"
        ? form[key].trim()
        : key === "website"
          ? normalizeWebsite(form[key]) || null
          : form[key].trim() || null,
    ]),
  ) as CompanyProfileInput;
}

function emptyCompanyCreateForm(): CompanyCreateForm {
  return {
    legal_name: "",
    trade_name: "",
    gstin: "",
    email: "",
    phone: "",
    address: "",
    state_code: "",
    postal_code: "",
    currency: "INR",
  };
}

function companyCreateInput(form: CompanyCreateForm): CreateCompanyInput {
  return {
    legal_name: form.legal_name.trim(),
    ...(form.trade_name.trim() ? { trade_name: form.trade_name.trim() } : {}),
    ...(form.gstin.trim() ? { gstin: form.gstin.trim().toUpperCase() } : {}),
    ...(form.email.trim() ? { email: form.email.trim() } : {}),
    ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
    ...(form.address.trim() ? { address: form.address.trim() } : {}),
    ...(form.state_code ? { state_code: form.state_code } : {}),
    ...(form.postal_code.trim()
      ? { postal_code: form.postal_code.trim() }
      : {}),
    ...(form.currency.trim() ? { currency: form.currency.trim() } : {}),
  };
}

function normalizeWebsite(value: string): string {
  const trimmed = value.trim();
  if (!trimmed || /^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function errorText(error: unknown): string {
  if (error instanceof ApiError) {
    const requestId = error.requestId ? ` Request ID: ${error.requestId}` : "";
    return `${error.message}${requestId}`;
  }
  return error instanceof Error
    ? error.message
    : "The request could not be completed.";
}

function logoImageSource(settings: CompanySellerSettings): string {
  return settings.logo_data_uri ?? "";
}

function qrCodeImageSource(settings: CompanySellerSettings): string {
  return settings.upi_qr_code_data_uri ?? "";
}

function imageDataUriPreview(value: string): string | undefined {
  return /^data:image\/(?:png|jpeg|webp);base64,/i.test(value)
    ? value
    : undefined;
}

function readBrandingImageFile(file: File, label: string): Promise<string> {
  const allowedTypes = ["image/png", "image/jpeg", "image/webp"];
  if (!allowedTypes.includes(file.type))
    return Promise.reject(
      new Error(`Choose a PNG, JPEG, or WebP ${label} image.`),
    );
  if (file.size > 1024 * 1024)
    return Promise.reject(
      new Error(`The ${label} image must be no larger than 1 MB.`),
    );

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("The image could not be read."));
    };
    reader.onerror = () =>
      reject(reader.error ?? new Error("The image could not be read."));
    reader.readAsDataURL(file);
  });
}

export function CompanySettingsPage({
  permissions,
  companyId,
  onCompanyUpdated,
  onCompanyCreated,
}: Props) {
  const canView =
    can("company.view", permissions) || can("company.manage", permissions);
  const canManage = can("company.manage", permissions);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const requestKey = JSON.stringify([companyId, loadAttempt]);
  const [loadResult, setLoadResult] = useState<CompanySettingsLoad | null>(
    null,
  );
  const currentLoad = loadResult?.key === requestKey ? loadResult : null;
  const loading = canView && Boolean(companyId) && currentLoad === null;
  const profile = currentLoad?.profile ?? null;
  const loadError = currentLoad?.error ?? "";
  const states = currentLoad?.states ?? [];
  const stateError = currentLoad?.stateError ?? "";
  const [form, setForm] = useState<ProfileForm>(emptyProfile);
  const [paymentDetails, setPaymentDetails] = useState<PaymentDetailsForm>(
    emptyPaymentDetailsForm,
  );
  const [newCompanyForm, setNewCompanyForm] = useState<CompanyCreateForm>(
    emptyCompanyCreateForm,
  );
  const [showNewCompanyForm, setShowNewCompanyForm] = useState(false);
  const [newCompanyBusy, setNewCompanyBusy] = useState(false);
  const [newCompanyError, setNewCompanyError] = useState("");
  const [newCompanyFieldErrors, setNewCompanyFieldErrors] = useState<
    Partial<Record<keyof CompanyCreateForm, string>>
  >({});
  const [newCompanyNotice, setNewCompanyNotice] = useState("");
  const [createdCompanyId, setCreatedCompanyId] = useState<string | null>(null);
  const [logoDataUri, setLogoDataUri] = useState("");
  const [qrCodeDataUri, setQrCodeDataUri] = useState("");
  const [signatureDataUri, setSignatureDataUri] = useState("");
  const [profileBusy, setProfileBusy] = useState(false);
  const [brandingBusy, setBrandingBusy] = useState(false);
  const [paymentDetailsBusy, setPaymentDetailsBusy] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [profileFieldErrors, setProfileFieldErrors] = useState<
    Record<string, string>
  >({});
  const [brandingError, setBrandingError] = useState("");
  const [paymentDetailsError, setPaymentDetailsError] = useState("");
  const [logoError, setLogoError] = useState("");
  const [qrCodeError, setQrCodeError] = useState("");
  const [signatureError, setSignatureError] = useState("");
  const [profileNotice, setProfileNotice] = useState("");
  const [brandingNotice, setBrandingNotice] = useState("");
  const [paymentDetailsNotice, setPaymentDetailsNotice] = useState("");

  useEffect(() => {
    if (!canView || !companyId) return undefined;
    const controller = new AbortController();
    const source = getCompanySettingsDataSource();
    const statesPromise = getGstStates(controller.signal).then(
      (stateOptions) => ({ states: stateOptions }),
      (error: unknown) => ({ stateError: errorText(error) }),
    );
    void Promise.all([
      source.getProfile(companyId, controller.signal),
      source.getSellerSettings(companyId, controller.signal),
      statesPromise,
    ])
      .then(([company, sellerSettings, stateResult]) => {
        if (controller.signal.aborted) return;
        setLoadResult({
          key: requestKey,
          profile: company,
          ...stateResult,
        });
        setForm(toProfileForm(company));
        setLogoDataUri(logoImageSource(sellerSettings));
        setQrCodeDataUri(qrCodeImageSource(sellerSettings));
        setSignatureDataUri(sellerSettings.signature_data_uri ?? "");
        setPaymentDetails(toPaymentDetailsForm(sellerSettings));
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setLoadResult({ key: requestKey, error: errorText(error) });
      });
    return () => controller.abort();
  }, [canView, companyId, requestKey]);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProfileError("");
    setProfileFieldErrors({});
    setProfileNotice("");
    const input = profileInput(form);
    const fieldErrors: Record<string, string> = {};
    if (!input.legal_name) {
      fieldErrors.legal_name = "Legal name is required.";
    }
    const stateCodes = new Set(states.map((state) => state.code));
    if (
      form.state_code &&
      states.length > 0 &&
      !stateCodes.has(form.state_code)
    ) {
      fieldErrors.state_code = "Select a valid state from the list.";
    }
    const gstinPrefix = form.gstin.trim().match(/^\d{2}/)?.[0];
    if (form.gstin.trim() && !form.state_code) {
      fieldErrors.state_code = "Select the state that matches the GSTIN.";
    } else if (
      gstinPrefix &&
      form.state_code &&
      gstinPrefix !== form.state_code
    ) {
      fieldErrors.gstin =
        "The GSTIN state prefix must match the selected state.";
      fieldErrors.state_code = "Select the state that matches the GSTIN.";
    }
    if (Object.keys(fieldErrors).length > 0) {
      setProfileError("Review the highlighted company details.");
      setProfileFieldErrors(fieldErrors);
      return;
    }

    setProfileBusy(true);
    try {
      const source = getCompanySettingsDataSource();
      await source.updateProfile(companyId, input);
      const updated = { ...profile, ...input };
      setLoadResult((current) =>
        current?.key === requestKey
          ? { ...current, profile: updated }
          : current,
      );
      setForm(toProfileForm(updated));
      onCompanyUpdated(updated);
      setProfileNotice("Company details saved.");
    } catch (error) {
      setProfileError(errorText(error));
      if (error instanceof ApiError) {
        setProfileFieldErrors(
          Object.fromEntries(
            Object.entries(error.errors).map(([key, messages]) => [
              key,
              messages[0] ?? "The value is invalid.",
            ]),
          ),
        );
      }
    } finally {
      setProfileBusy(false);
    }
  }

  async function activateCreatedCompany(createdId: string) {
    setNewCompanyError("");
    try {
      await onCompanyCreated(createdId);
      setCreatedCompanyId(null);
      setShowNewCompanyForm(false);
      setNewCompanyForm(emptyCompanyCreateForm());
      setNewCompanyNotice("Company created and switched to.");
    } catch (error) {
      setNewCompanyError(
        `Company was created, but could not switch to it: ${errorText(error)}`,
      );
    }
  }

  async function submitNewCompany(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNewCompanyError("");
    setNewCompanyNotice("");
    setNewCompanyFieldErrors({});

    const fieldErrors: Partial<Record<keyof CompanyCreateForm, string>> = {};
    if (!newCompanyForm.legal_name.trim())
      fieldErrors.legal_name = "Legal name is required.";
    const stateCodes = new Set(states.map((state) => state.code));
    if (
      newCompanyForm.state_code &&
      states.length > 0 &&
      !stateCodes.has(newCompanyForm.state_code)
    ) {
      fieldErrors.state_code = "Select a valid state from the list.";
    }
    const gstinPrefix = newCompanyForm.gstin
      .trim()
      .toUpperCase()
      .match(/^\d{2}/)?.[0];
    if (newCompanyForm.gstin.trim() && !newCompanyForm.state_code) {
      fieldErrors.state_code = "Select the state that matches the GSTIN.";
    } else if (
      gstinPrefix &&
      newCompanyForm.state_code &&
      gstinPrefix !== newCompanyForm.state_code
    ) {
      fieldErrors.gstin =
        "The GSTIN state prefix must match the selected state.";
      fieldErrors.state_code = "Select the state that matches the GSTIN.";
    }
    if (Object.keys(fieldErrors).length > 0) {
      setNewCompanyError("Review the highlighted company details.");
      setNewCompanyFieldErrors(fieldErrors);
      return;
    }

    setNewCompanyBusy(true);
    try {
      const createdId = await getCompanyDataSource().createCompany(
        companyCreateInput(newCompanyForm),
      );
      setCreatedCompanyId(createdId);
      await activateCreatedCompany(createdId);
    } catch (error) {
      setNewCompanyError(`Company could not be created: ${errorText(error)}`);
      if (error instanceof ApiError) {
        const serverErrors: Partial<Record<keyof CompanyCreateForm, string>> =
          {};
        for (const [field, messages] of Object.entries(error.errors)) {
          const knownField = companyCreateFields.find(
            (item) => item.key === field,
          );
          if (knownField)
            serverErrors[knownField.key] =
              messages[0] ?? "The value is invalid.";
        }
        setNewCompanyFieldErrors(serverErrors);
      }
    } finally {
      setNewCompanyBusy(false);
    }
  }

  async function retryCompanySwitch() {
    if (!createdCompanyId) return;
    setNewCompanyBusy(true);
    try {
      await activateCreatedCompany(createdCompanyId);
    } finally {
      setNewCompanyBusy(false);
    }
  }

  async function saveBranding(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBrandingError("");
    setBrandingNotice("");
    setBrandingBusy(true);
    try {
      const source = getCompanySettingsDataSource();
      await source.updateSellerSettings(companyId, {
        logo_data_uri: logoDataUri || null,
        upi_qr_code_data_uri: qrCodeDataUri || null,
        signature_data_uri: signatureDataUri || null,
      });
      setBrandingNotice("Invoice branding saved.");
    } catch (error) {
      setBrandingError(errorText(error));
    } finally {
      setBrandingBusy(false);
    }
  }

  async function savePaymentDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPaymentDetailsError("");
    setPaymentDetailsNotice("");
    setPaymentDetailsBusy(true);
    try {
      await getCompanySettingsDataSource().updateSellerSettings(
        companyId,
        paymentDetailsInput(paymentDetails),
      );
      setPaymentDetailsNotice("Payment details saved.");
    } catch (error) {
      setPaymentDetailsError(errorText(error));
    } finally {
      setPaymentDetailsBusy(false);
    }
  }

  async function chooseBrandingImage(
    event: ChangeEvent<HTMLInputElement>,
    setDataUri: (value: string) => void,
    setError: (value: string) => void,
    label: string,
  ) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setError("");
    try {
      setDataUri(await readBrandingImageFile(file, label));
    } catch (error) {
      setError(errorText(error));
    } finally {
      input.value = "";
    }
  }

  const logoPreview = imageDataUriPreview(logoDataUri);
  const qrPreview = imageDataUriPreview(qrCodeDataUri);
  const signaturePreview = imageDataUriPreview(signatureDataUri);

  if (!canView && !canManage) {
    return (
      <section className="masters-page company-settings-page">
        <header className="page-header masters-header">
          <div>
            <p className="eyebrow">Admin</p>
            <h1 tabIndex={-1}>Company settings</h1>
          </div>
        </header>
        <p className="notice-box" role="alert">
          You do not have access to company settings.
        </p>
      </section>
    );
  }

  return (
    <section className="masters-page company-settings-page">
      <header className="page-header masters-header">
        <div>
          <p className="eyebrow">Admin</p>
          <h1 tabIndex={-1}>Company settings</h1>
          <p>
            Review and update the business details used across finance
            documents.
          </p>
        </div>
        <div className="page-header-actions">
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              setShowNewCompanyForm((current) => !current);
              setNewCompanyError("");
              setNewCompanyNotice("");
            }}
            disabled={newCompanyBusy}
          >
            {showNewCompanyForm ? "Cancel" : "Create company"}
          </button>
        </div>
      </header>

      {newCompanyNotice ? (
        <p className="notice-box" role="status">
          {newCompanyNotice}
        </p>
      ) : null}
      {newCompanyError ? (
        <p className="notice-box" role="alert">
          {newCompanyError}{" "}
          {createdCompanyId ? (
            <button
              type="button"
              className="secondary-button"
              onClick={() => void retryCompanySwitch()}
              disabled={newCompanyBusy}
            >
              Retry company switch
            </button>
          ) : null}
        </p>
      ) : null}
      {showNewCompanyForm ? (
        <form
          className="panel master-form company-settings-form"
          onSubmit={submitNewCompany}
        >
          <div className="company-settings-section-heading">
            <div>
              <h2>Create another company</h2>
              <p>
                The new company will belong to your account and become the
                selected company.
              </p>
            </div>
          </div>
          <div className="form-grid">
            {companyCreateFields.map(({ key, label, required }) => (
              <div
                key={key}
                className={`company-settings-field${key === "address" ? " wide" : ""}`}
              >
                <label htmlFor={`new-company-${key}`}>{label}</label>
                {key === "address" ? (
                  <textarea
                    id={`new-company-${key}`}
                    rows={3}
                    value={newCompanyForm[key]}
                    aria-invalid={Boolean(newCompanyFieldErrors[key])}
                    aria-describedby={
                      newCompanyFieldErrors[key]
                        ? `new-company-${key}-error`
                        : undefined
                    }
                    onChange={(event) => {
                      setNewCompanyForm((current) => ({
                        ...current,
                        [key]: event.target.value,
                      }));
                      setNewCompanyFieldErrors((current) => ({
                        ...current,
                        [key]: undefined,
                      }));
                      setNewCompanyError("");
                    }}
                    disabled={newCompanyBusy}
                    required={required}
                  />
                ) : key === "state_code" ? (
                  <select
                    id={`new-company-${key}`}
                    value={newCompanyForm[key]}
                    aria-invalid={Boolean(newCompanyFieldErrors[key])}
                    aria-describedby={
                      newCompanyFieldErrors[key]
                        ? `new-company-${key}-error`
                        : undefined
                    }
                    onChange={(event) => {
                      setNewCompanyForm((current) => ({
                        ...current,
                        [key]: event.target.value,
                      }));
                      setNewCompanyFieldErrors((current) => ({
                        ...current,
                        [key]: undefined,
                      }));
                      setNewCompanyError("");
                    }}
                    disabled={newCompanyBusy}
                    required={required}
                  >
                    <option value="">Select a state</option>
                    {states.map((state) => (
                      <option key={state.code} value={state.code}>
                        {state.name} ({state.code})
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id={`new-company-${key}`}
                    value={newCompanyForm[key]}
                    type={key === "email" ? "email" : "text"}
                    aria-invalid={Boolean(newCompanyFieldErrors[key])}
                    aria-describedby={
                      newCompanyFieldErrors[key]
                        ? `new-company-${key}-error`
                        : undefined
                    }
                    onChange={(event) => {
                      setNewCompanyForm((current) => ({
                        ...current,
                        [key]: event.target.value,
                      }));
                      setNewCompanyFieldErrors((current) => ({
                        ...current,
                        [key]: undefined,
                      }));
                      setNewCompanyError("");
                    }}
                    disabled={newCompanyBusy}
                    required={required}
                  />
                )}
                {newCompanyFieldErrors[key] ? (
                  <small
                    className="field-error"
                    id={`new-company-${key}-error`}
                    role="alert"
                  >
                    {newCompanyFieldErrors[key]}
                  </small>
                ) : null}
              </div>
            ))}
          </div>
          <div className="form-actions">
            <button
              type="submit"
              className="primary-button"
              disabled={newCompanyBusy}
            >
              {newCompanyBusy ? "Creating company…" : "Create company"}
            </button>
          </div>
        </form>
      ) : null}

      {!canManage ? (
        <p className="notice-box" role="status">
          You can view company details, but need the company.manage permission
          to make changes.
        </p>
      ) : null}
      {loading ? <p role="status">Loading company settings…</p> : null}
      {!loading && loadError ? (
        <div className="notice-box" role="alert">
          <p>Company settings could not be loaded: {loadError}</p>
          <button
            type="button"
            className="secondary-button"
            onClick={() => setLoadAttempt((attempt) => attempt + 1)}
          >
            Retry
          </button>
        </div>
      ) : null}

      {!loading && !loadError && profile ? (
        <>
          <form
            className="panel master-form company-settings-form"
            onSubmit={saveProfile}
          >
            <div className="company-settings-section-heading">
              <div>
                <h2>Business details</h2>
                <p>These details appear on invoices and company records.</p>
              </div>
            </div>
            <div className="form-grid">
              {profileFields.map(({ key, label, required }) => (
                <div
                  key={key}
                  className={`company-settings-field${key === "address" ? " wide" : ""}`}
                >
                  <label htmlFor={`company-${key}`}>{label}</label>
                  {key === "address" ? (
                    <textarea
                      id={`company-${key}`}
                      rows={3}
                      value={form[key]}
                      aria-invalid={Boolean(profileFieldErrors[key])}
                      aria-describedby={
                        profileFieldErrors[key] ? `${key}-error` : undefined
                      }
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          [key]: event.target.value,
                        }))
                      }
                      disabled={!canManage || profileBusy}
                      required={required}
                    />
                  ) : key === "state_code" ? (
                    <select
                      id={`company-${key}`}
                      value={form[key]}
                      aria-invalid={Boolean(profileFieldErrors[key])}
                      aria-describedby={
                        profileFieldErrors[key] ? `${key}-error` : undefined
                      }
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          [key]: event.target.value,
                        }))
                      }
                      disabled={!canManage || profileBusy}
                    >
                      <option value="">Select a state</option>
                      {form.state_code &&
                      !states.some(
                        (state) => state.code === form.state_code,
                      ) ? (
                        <option value={form.state_code}>
                          Unknown state code ({form.state_code})
                        </option>
                      ) : null}
                      {states.map((state) => (
                        <option key={state.code} value={state.code}>
                          {state.name} ({state.code})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      id={`company-${key}`}
                      value={form[key]}
                      aria-invalid={Boolean(profileFieldErrors[key])}
                      aria-describedby={
                        profileFieldErrors[key] ? `${key}-error` : undefined
                      }
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          [key]: event.target.value,
                        }))
                      }
                      onBlur={
                        key === "website"
                          ? () =>
                              setForm((current) => ({
                                ...current,
                                website: normalizeWebsite(current.website),
                              }))
                          : undefined
                      }
                      placeholder={
                        key === "website" ? "https://example.com" : undefined
                      }
                      disabled={!canManage || profileBusy}
                      required={required}
                      type={
                        key === "email"
                          ? "email"
                          : key === "website"
                            ? "url"
                            : "text"
                      }
                    />
                  )}
                  {profileFieldErrors[key] ? (
                    <small
                      className="field-error"
                      id={`${key}-error`}
                      role="alert"
                    >
                      {profileFieldErrors[key]}
                    </small>
                  ) : null}
                </div>
              ))}
            </div>
            {stateError ? (
              <p className="notice-box" role="alert">
                The state list could not be loaded: {stateError}. State codes
                are validated against the server list.{" "}
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setLoadAttempt((attempt) => attempt + 1)}
                >
                  Retry state list
                </button>
              </p>
            ) : null}
            {profileError ? (
              <p className="notice-box" role="alert">
                Company details could not be saved: {profileError}
              </p>
            ) : null}
            {profileNotice ? (
              <p className="notice-box" role="status">
                {profileNotice}
              </p>
            ) : null}
            {canManage ? (
              <div className="form-actions">
                <button
                  type="submit"
                  className="primary-button"
                  disabled={profileBusy}
                >
                  {profileBusy ? "Saving…" : "Save company details"}
                </button>
              </div>
            ) : null}
          </form>

          <form
            className="panel master-form company-payment-form"
            onSubmit={savePaymentDetails}
          >
            <div className="company-settings-section-heading">
              <div>
                <h2>Payment details</h2>
                <p>
                  These details are available to customers on your invoices.
                </p>
              </div>
            </div>
            <div className="form-grid">
              {paymentDetailsFields.map(({ key, label }) => (
                <div key={key} className="company-settings-field">
                  <label htmlFor={`payment-${key}`}>{label}</label>
                  <input
                    id={`payment-${key}`}
                    type="text"
                    inputMode={key === "account_number" ? "numeric" : undefined}
                    autoCapitalize={key === "ifsc" ? "characters" : undefined}
                    autoComplete="off"
                    value={paymentDetails[key]}
                    onChange={(event) =>
                      setPaymentDetails((current) => ({
                        ...current,
                        [key]: event.target.value,
                      }))
                    }
                    onBlur={
                      key === "ifsc"
                        ? () =>
                            setPaymentDetails((current) => ({
                              ...current,
                              ifsc: current.ifsc.trim().toUpperCase(),
                            }))
                        : undefined
                    }
                    disabled={!canManage || paymentDetailsBusy}
                  />
                </div>
              ))}
            </div>
            {paymentDetailsError ? (
              <p className="notice-box" role="alert">
                Payment details could not be saved: {paymentDetailsError}
              </p>
            ) : null}
            {paymentDetailsNotice ? (
              <p className="notice-box" role="status">
                {paymentDetailsNotice}
              </p>
            ) : null}
            {canManage ? (
              <div className="form-actions">
                <button
                  type="submit"
                  className="primary-button"
                  disabled={paymentDetailsBusy}
                >
                  {paymentDetailsBusy ? "Saving…" : "Save payment details"}
                </button>
              </div>
            ) : null}
          </form>

          {permissions.some((permission) =>
            [
              "accounting.view",
              "accounting.manage",
              "payment.view",
              "payment.manage",
            ].includes(permission),
          ) ? (
            <DepositAccountSetup
              companyId={companyId}
              permissions={permissions}
            />
          ) : null}

          <form
            className="panel master-form company-logo-form"
            onSubmit={saveBranding}
          >
            <div className="company-settings-section-heading">
              <div>
                <h2>Invoice branding</h2>
                <p>Configure the images shown on company sales documents.</p>
              </div>
            </div>
            <div className="company-logo-editor">
              <div className="company-branding-field">
                <div className="company-logo-preview">
                  {logoPreview ? (
                    <img src={logoPreview} alt="Company logo preview" />
                  ) : (
                    <span aria-hidden="true">
                      {(form.trade_name || form.legal_name || "Company")
                        .slice(0, 1)
                        .toLocaleUpperCase()}
                    </span>
                  )}
                </div>
                {logoDataUri && !logoPreview ? (
                  <small className="field-error" role="alert">
                    The company logo data URI is not a supported image.
                  </small>
                ) : null}
                <label htmlFor="company-logo-file">Company logo image</label>
                <input
                  id="company-logo-file"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(event) =>
                    void chooseBrandingImage(
                      event,
                      setLogoDataUri,
                      setLogoError,
                      "company logo",
                    )
                  }
                  disabled={!canManage || brandingBusy}
                />
                <small>PNG, JPEG, or WebP; maximum 1 MB.</small>
                {logoDataUri && canManage ? (
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => {
                      setLogoDataUri("");
                      setLogoError("");
                    }}
                    disabled={brandingBusy}
                  >
                    Remove company logo
                  </button>
                ) : null}
                {logoError ? (
                  <small className="field-error" role="alert">
                    {logoError}
                  </small>
                ) : null}
              </div>
              <div className="company-branding-field">
                <div className="company-logo-preview">
                  {qrPreview ? (
                    <img src={qrPreview} alt="UPI QR code preview" />
                  ) : (
                    <span aria-hidden="true">QR</span>
                  )}
                </div>
                {qrCodeDataUri && !qrPreview ? (
                  <small className="field-error" role="alert">
                    The UPI QR code data URI is not a supported image.
                  </small>
                ) : null}
                <label htmlFor="company-qr-file">UPI QR code image</label>
                <input
                  id="company-qr-file"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(event) =>
                    void chooseBrandingImage(
                      event,
                      setQrCodeDataUri,
                      setQrCodeError,
                      "UPI QR code",
                    )
                  }
                  disabled={!canManage || brandingBusy}
                />
                <small>PNG, JPEG, or WebP; maximum 1 MB.</small>
                {qrCodeDataUri && canManage ? (
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => {
                      setQrCodeDataUri("");
                      setQrCodeError("");
                    }}
                    disabled={brandingBusy}
                  >
                    Remove UPI QR code
                  </button>
                ) : null}
                {qrCodeError ? (
                  <small className="field-error" role="alert">
                    {qrCodeError}
                  </small>
                ) : null}
              </div>
              <div className="company-branding-field">
                <div className="company-logo-preview company-signature-preview">
                  {signaturePreview ? (
                    <img
                      src={signaturePreview}
                      alt="Authorized signature preview"
                    />
                  ) : (
                    <span>No signature</span>
                  )}
                </div>
                <label htmlFor="company-signature-file">
                  Authorized signature image
                </label>
                <input
                  id="company-signature-file"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(event) =>
                    void chooseBrandingImage(
                      event,
                      setSignatureDataUri,
                      setSignatureError,
                      "signature",
                    )
                  }
                  disabled={!canManage || brandingBusy}
                />
                <small>PNG, JPEG, or WebP; maximum 1 MB.</small>
                {signatureDataUri && canManage ? (
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => setSignatureDataUri("")}
                    disabled={brandingBusy}
                  >
                    Remove signature
                  </button>
                ) : null}
                {signatureError ? (
                  <small className="field-error" role="alert">
                    {signatureError}
                  </small>
                ) : null}
              </div>
            </div>
            {brandingError ? (
              <p className="notice-box" role="alert">
                Invoice branding could not be saved: {brandingError}
              </p>
            ) : null}
            {brandingNotice ? (
              <p className="notice-box" role="status">
                {brandingNotice}
              </p>
            ) : null}
            {canManage ? (
              <div className="form-actions">
                <button
                  type="submit"
                  className="primary-button"
                  disabled={brandingBusy}
                >
                  {brandingBusy ? "Saving…" : "Save invoice branding"}
                </button>
              </div>
            ) : null}
          </form>
        </>
      ) : null}
    </section>
  );
}
