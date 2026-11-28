import { StrictMode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../shared/api/httpClient";
import { DepositAccountSetup } from "../features/admin/DepositAccountSetup";
import {
  type CompanyProfile,
  type CompanySellerSettings,
} from "../features/admin/companySettingsDataSource";

const companySettingsMocks = vi.hoisted(() => ({
  getProfile: vi.fn(),
  updateProfile: vi.fn(),
  getSellerSettings: vi.fn(),
  updateSellerSettings: vi.fn(),
  uploadSellerImage: vi.fn(),
  createCompany: vi.fn(),
  getGstStates: vi.fn(),
  listPaymentAccounts: vi.fn(),
  listPaymentMethods: vi.fn(),
  createPaymentAccount: vi.fn(),
  updatePaymentMethodDepositAccount: vi.fn(),
}));

vi.mock("../features/admin/companySettingsDataSource", () => ({
  getCompanySettingsDataSource: () => companySettingsMocks,
}));

vi.mock("../features/masters/partyDataSource", () => ({
  getGstStates: (...args: unknown[]) =>
    companySettingsMocks.getGstStates(...args),
}));

vi.mock("../features/company/companyDataSource", () => ({
  getCompanyDataSource: () => ({
    createCompany: (...args: unknown[]) =>
      companySettingsMocks.createCompany(...args),
  }),
}));

vi.mock("../features/payments/paymentDataSource", () => ({
  RealPaymentDataSource: class {
    depositAccounts(...args: unknown[]) {
      return companySettingsMocks.listPaymentAccounts(...args);
    }
    paymentMethods(...args: unknown[]) {
      return companySettingsMocks.listPaymentMethods(...args);
    }
    createPaymentAccount(...args: unknown[]) {
      return companySettingsMocks.createPaymentAccount(...args);
    }
    updatePaymentMethodDepositAccount(...args: unknown[]) {
      return companySettingsMocks.updatePaymentMethodDepositAccount(...args);
    }
  },
}));

import { CompanySettingsPage } from "../features/admin/CompanySettingsPage";

const initialProfile: CompanyProfile = {
  id: "company-1",
  legal_name: "Example Private Limited",
  trade_name: "Example",
  gstin: "27AAAAA0000A1Z5",
  pan: "AAAAA0000A",
  company_code: "EX",
  website: "https://example.test",
  email: "finance@example.test",
  phone: "9876543210",
  address: "1 Finance Street",
  state_code: "27",
  postal_code: "400001",
  currency: "INR",
};
const initialSellerSettings: CompanySellerSettings = {
  logo_data_uri: "data:image/webp;base64,bG9nbw==",
  upi_qr_code_data_uri: "data:image/jpeg;base64,cXI=",
  upi_id: "business@upi",
  bank_name: "Example Bank",
  account_holder: "Example Private Limited",
  account_number: "001234567890",
  ifsc: "EXAM0000001",
  branch: "Raipur",
};
const gstStates = [
  { code: "27", name: "Maharashtra" },
  { code: "29", name: "Karnataka" },
];

function renderSettings(
  permissions: Array<
    | "company.view"
    | "company.manage"
    | "accounting.view"
    | "accounting.manage"
    | "payment.view"
    | "payment.manage"
  >,
) {
  const onCompanyUpdated = vi.fn();
  const onCompanyCreated = vi.fn().mockResolvedValue(undefined);
  render(
    <CompanySettingsPage
      permissions={permissions}
      companyId="company-1"
      onCompanyUpdated={onCompanyUpdated}
      onCompanyCreated={onCompanyCreated}
    />,
  );
  return { onCompanyUpdated, onCompanyCreated };
}

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  sessionStorage.setItem("finance-crm:token", "test-bearer");
  companySettingsMocks.createCompany.mockReset();
  companySettingsMocks.updateSellerSettings
    .mockReset()
    .mockResolvedValue(initialSellerSettings);
  companySettingsMocks.uploadSellerImage
    .mockReset()
    .mockResolvedValue(initialSellerSettings);
  companySettingsMocks.getGstStates.mockResolvedValue(gstStates);
  companySettingsMocks.listPaymentAccounts.mockReset().mockResolvedValue([]);
  companySettingsMocks.listPaymentMethods.mockReset().mockResolvedValue([]);
  companySettingsMocks.createPaymentAccount
    .mockReset()
    .mockResolvedValue(undefined);
  companySettingsMocks.updatePaymentMethodDepositAccount
    .mockReset()
    .mockResolvedValue(undefined);
});

describe("CompanySettingsPage", () => {
  it("does not fetch deposit settings without a session token", () => {
    sessionStorage.removeItem("finance-crm:token");

    render(
      <DepositAccountSetup
        companyId="company-1"
        permissions={["accounting.view", "payment.manage"]}
      />,
    );

    expect(companySettingsMocks.listPaymentAccounts).not.toHaveBeenCalled();
    expect(companySettingsMocks.listPaymentMethods).not.toHaveBeenCalled();
  });

  it("starts one deposit settings load after StrictMode effect cleanup", async () => {
    render(
      <StrictMode>
        <DepositAccountSetup
          companyId="company-1"
          permissions={["accounting.view", "payment.manage"]}
        />
      </StrictMode>,
    );

    expect(
      await screen.findByText(/No eligible accounts yet/),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("No active payment methods are available."),
    ).toBeInTheDocument();
    expect(companySettingsMocks.listPaymentAccounts).toHaveBeenCalledTimes(1);
    expect(companySettingsMocks.listPaymentMethods).toHaveBeenCalledTimes(1);

    const [, accountSignal] =
      companySettingsMocks.listPaymentAccounts.mock.calls[0] ?? [];
    const [, methodSignal] =
      companySettingsMocks.listPaymentMethods.mock.calls[0] ?? [];
    expect(accountSignal).toBe(methodSignal);
    expect(accountSignal).toMatchObject({ aborted: false });
  });

  it("does not load company settings without a session token", () => {
    sessionStorage.removeItem("finance-crm:token");

    renderSettings(["company.view", "company.manage"]);

    expect(companySettingsMocks.getProfile).not.toHaveBeenCalled();
    expect(companySettingsMocks.getSellerSettings).not.toHaveBeenCalled();
    expect(companySettingsMocks.getGstStates).not.toHaveBeenCalled();
  });

  it("starts one fresh settings load after StrictMode effect cleanup", async () => {
    companySettingsMocks.getProfile.mockResolvedValue(initialProfile);
    companySettingsMocks.getSellerSettings.mockResolvedValue(
      initialSellerSettings,
    );

    render(
      <StrictMode>
        <CompanySettingsPage
          permissions={["company.view", "company.manage"]}
          companyId="company-1"
          onCompanyUpdated={vi.fn()}
          onCompanyCreated={vi.fn().mockResolvedValue(undefined)}
        />
      </StrictMode>,
    );

    expect(
      await screen.findByRole("option", { name: "Maharashtra (27)" }),
    ).toBeVisible();
    expect(companySettingsMocks.getProfile).toHaveBeenCalledTimes(1);
    expect(companySettingsMocks.getSellerSettings).toHaveBeenCalledTimes(1);
    expect(companySettingsMocks.getGstStates).toHaveBeenCalledTimes(1);

    const [, profileSignal] =
      companySettingsMocks.getProfile.mock.calls[0] ?? [];
    const [, sellerSettingsSignal] =
      companySettingsMocks.getSellerSettings.mock.calls[0] ?? [];
    expect(profileSignal).toBe(sellerSettingsSignal);
    expect(profileSignal?.aborted).toBe(false);
  });

  it("loads real GST states for a selectable state code", async () => {
    companySettingsMocks.getProfile.mockResolvedValue(initialProfile);
    companySettingsMocks.getSellerSettings.mockResolvedValue(
      initialSellerSettings,
    );
    companySettingsMocks.getGstStates.mockResolvedValue(gstStates);
    renderSettings(["company.view", "company.manage"]);

    expect(
      await screen.findByRole("option", { name: "Maharashtra (27)" }),
    ).toBeVisible();
    expect(screen.getByLabelText("State")).toHaveValue("27");
    expect(screen.getByLabelText("Bank name")).toHaveValue("Example Bank");
    expect(screen.getByAltText("UPI QR code preview")).toHaveAttribute(
      "src",
      initialSellerSettings.upi_qr_code_data_uri,
    );
    expect(screen.getByAltText("Company logo preview")).toHaveAttribute(
      "src",
      initialSellerSettings.logo_data_uri,
    );
  });

  it("shows branding without manual path inputs", async () => {
    companySettingsMocks.getProfile.mockResolvedValue(initialProfile);
    companySettingsMocks.getSellerSettings.mockResolvedValue({
      logo_path: "logo.webp",
      upi_qr_code_path: "companies/company-1/upi-qr.png",
      signature_stamp_path: "companies/company-1/signature.png",
    });
    companySettingsMocks.updateSellerSettings.mockResolvedValue({
      logo_path: "companies/company-1/new-logo.png",
      upi_qr_code_path: "companies/company-1/upi-qr.png",
      signature_stamp_path: "companies/company-1/signature.png",
      logo_data_uri: "data:image/png;base64,bG9nbw==",
    });
    renderSettings(["company.view", "company.manage"]);

    expect(
      await screen.findByRole("heading", { name: "Invoice branding" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText("Company logo path"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Use an existing PNG, JPEG, GIF, or WebP file/),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByAltText("Company logo preview"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByAltText("UPI QR code preview"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByAltText("Authorized signature preview"),
    ).not.toBeInTheDocument();
  });

  it("uploads a supported image and previews the returned data URI", async () => {
    const updatedSettings = {
      ...initialSellerSettings,
      logo_path: "companies/company-1/new-logo.webp",
      logo_data_uri: "data:image/webp;base64,bmV3LWxvZ28=",
    };
    companySettingsMocks.getProfile.mockResolvedValue(initialProfile);
    companySettingsMocks.getSellerSettings.mockResolvedValue(
      initialSellerSettings,
    );
    companySettingsMocks.uploadSellerImage.mockResolvedValue(updatedSettings);
    renderSettings(["company.view", "company.manage"]);
    const file = new File(["logo"], "new-logo.webp", { type: "image/webp" });

    fireEvent.change(await screen.findByLabelText("Upload company logo"), {
      target: { files: [file] },
    });

    await waitFor(() => {
      expect(companySettingsMocks.uploadSellerImage).toHaveBeenCalledWith(
        "company-1",
        "logo",
        file,
      );
    });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Company logo uploaded.",
    );
    expect(await screen.findByAltText("Company logo preview")).toHaveAttribute(
      "src",
      updatedSettings.logo_data_uri,
    );
  });

  it("rejects SVG uploads before sending a request", async () => {
    companySettingsMocks.getProfile.mockResolvedValue(initialProfile);
    companySettingsMocks.getSellerSettings.mockResolvedValue(
      initialSellerSettings,
    );
    renderSettings(["company.view", "company.manage"]);
    const file = new File(["<svg />"], "logo.svg", {
      type: "image/svg+xml",
    });

    fireEvent.change(await screen.findByLabelText("Upload company logo"), {
      target: { files: [file] },
    });

    expect(
      await screen.findByText("Choose a PNG, JPEG, GIF, or WebP image."),
    ).toBeVisible();
    expect(companySettingsMocks.uploadSellerImage).not.toHaveBeenCalled();
  });

  it("rejects images larger than 5 MB before sending a request", async () => {
    companySettingsMocks.getProfile.mockResolvedValue(initialProfile);
    companySettingsMocks.getSellerSettings.mockResolvedValue(
      initialSellerSettings,
    );
    renderSettings(["company.view", "company.manage"]);
    const file = new File([new Uint8Array(5 * 1024 * 1024 + 1)], "logo.png", {
      type: "image/png",
    });

    fireEvent.change(await screen.findByLabelText("Upload company logo"), {
      target: { files: [file] },
    });

    expect(
      await screen.findByText("The image must be no larger than 5 MB."),
    ).toBeVisible();
    expect(companySettingsMocks.uploadSellerImage).not.toHaveBeenCalled();
  });

  it("renders all branding data URIs returned by seller settings", async () => {
    companySettingsMocks.getProfile.mockResolvedValue(initialProfile);
    companySettingsMocks.getSellerSettings.mockResolvedValue({
      logo_data_uri: "data:image/gif;base64,bG9nbw==",
      upi_qr_code_data_uri: "data:image/png;base64,cXI=",
      signature_data_uri: "data:image/gif;base64,c2ln",
    });
    renderSettings(["company.view"]);

    expect(await screen.findByAltText("Company logo preview")).toHaveAttribute(
      "src",
      "data:image/gif;base64,bG9nbw==",
    );
    expect(screen.getByAltText("UPI QR code preview")).toHaveAttribute(
      "src",
      "data:image/png;base64,cXI=",
    );
    expect(screen.getByAltText("Authorized signature preview")).toHaveAttribute(
      "src",
      "data:image/gif;base64,c2ln",
    );
  });

  it("loads real company details and saves profile changes", async () => {
    const updatedProfile = { ...initialProfile, legal_name: "Updated Limited" };
    companySettingsMocks.getProfile.mockResolvedValue(initialProfile);
    companySettingsMocks.getSellerSettings.mockResolvedValue(
      initialSellerSettings,
    );
    companySettingsMocks.updateProfile.mockResolvedValue(undefined);
    const { onCompanyUpdated } = renderSettings([
      "company.view",
      "company.manage",
    ]);

    expect(await screen.findByLabelText("Legal name")).toBeVisible();
    expect(screen.getByAltText("Company logo preview")).toHaveAttribute(
      "src",
      initialSellerSettings.logo_data_uri,
    );
    fireEvent.change(screen.getByLabelText("Legal name"), {
      target: { value: "Updated Limited" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Save company details" }),
    );

    await waitFor(() => {
      expect(companySettingsMocks.updateProfile).toHaveBeenCalledWith(
        "company-1",
        expect.objectContaining({ legal_name: "Updated Limited" }),
      );
    });
    expect(onCompanyUpdated).toHaveBeenCalledWith(updatedProfile);
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Company details saved.",
    );
  });

  it("creates a company and asks the app to refresh and select it", async () => {
    companySettingsMocks.getProfile.mockResolvedValue(initialProfile);
    companySettingsMocks.getSellerSettings.mockResolvedValue(
      initialSellerSettings,
    );
    companySettingsMocks.createCompany.mockResolvedValue("company-2");
    const { onCompanyCreated } = renderSettings([
      "company.view",
      "company.manage",
    ]);

    fireEvent.click(
      await screen.findByRole("button", { name: "Create company" }),
    );
    fireEvent.change(
      screen.getByLabelText("Legal name", {
        selector: "#new-company-legal_name",
      }),
      { target: { value: "Second Company Ltd" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Create company" }));

    await waitFor(() => {
      expect(companySettingsMocks.createCompany).toHaveBeenCalledWith({
        legal_name: "Second Company Ltd",
        currency: "INR",
      });
      expect(onCompanyCreated).toHaveBeenCalledWith("company-2");
    });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Company created and switched to.",
    );
  });

  it("does not show manual stored-path fields", async () => {
    companySettingsMocks.getProfile.mockResolvedValue(initialProfile);
    companySettingsMocks.getSellerSettings.mockResolvedValue(
      initialSellerSettings,
    );
    renderSettings(["company.view", "company.manage"]);

    await screen.findByRole("heading", { name: "Invoice branding" });
    expect(screen.queryByLabelText(/logo path/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/QR code path/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/signature path/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Use an existing PNG/i)).not.toBeInTheDocument();
  });

  it("removes a stored signature path without sending an image data URI", async () => {
    companySettingsMocks.getProfile.mockResolvedValue(initialProfile);
    companySettingsMocks.getSellerSettings.mockResolvedValue({
      ...initialSellerSettings,
      signature_stamp_path: "companies/company-1/signature.png",
    });
    renderSettings(["company.view", "company.manage"]);

    fireEvent.click(
      await screen.findByRole("button", { name: "Remove signature" }),
    );

    await waitFor(() => {
      expect(companySettingsMocks.updateSellerSettings).toHaveBeenCalledWith(
        "company-1",
        { signature_stamp_path: null },
      );
    });
    expect(
      screen.queryByAltText("Authorized signature preview"),
    ).not.toBeInTheDocument();
  });

  it("creates an eligible ledger and assigns it as a payment method default", async () => {
    const account = {
      id: 51,
      code: "BANK-01",
      name: "Operating Bank",
      type: "asset",
      is_active: true,
      is_group: false,
      is_payment_account: true,
    };
    companySettingsMocks.getProfile.mockResolvedValue(initialProfile);
    companySettingsMocks.getSellerSettings.mockResolvedValue(
      initialSellerSettings,
    );
    companySettingsMocks.listPaymentAccounts
      .mockResolvedValueOnce([])
      .mockResolvedValue([account]);
    companySettingsMocks.listPaymentMethods.mockResolvedValue([
      {
        id: 12,
        name: "Bank Transfer",
        value: "bank_transfer",
        is_active: true,
        deposit_account_id: null,
        deposit_account: null,
      },
    ]);

    renderSettings([
      "company.view",
      "company.manage",
      "accounting.view",
      "accounting.manage",
      "payment.view",
      "payment.manage",
    ]);

    fireEvent.change(await screen.findByLabelText("Account code"), {
      target: { value: "BANK-01" },
    });
    fireEvent.change(screen.getByLabelText("Account name"), {
      target: { value: "Operating Bank" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Create deposit account" }),
    );

    await waitFor(() => {
      expect(companySettingsMocks.createPaymentAccount).toHaveBeenCalledWith(
        "company-1",
        { code: "BANK-01", name: "Operating Bank" },
      );
    });
    expect(
      await screen.findByRole("option", { name: "BANK-01 — Operating Bank" }),
    ).toBeInTheDocument();

    fireEvent.change(
      await screen.findByLabelText("Default deposit account for Bank Transfer"),
      { target: { value: "51" } },
    );
    await waitFor(() => {
      expect(
        companySettingsMocks.updatePaymentMethodDepositAccount,
      ).toHaveBeenCalledWith("company-1", 12, 51);
    });
  });

  it("saves UPI and bank details through seller settings", async () => {
    companySettingsMocks.getProfile.mockResolvedValue(initialProfile);
    companySettingsMocks.getSellerSettings.mockResolvedValue(
      initialSellerSettings,
    );
    companySettingsMocks.getGstStates.mockResolvedValue(gstStates);
    renderSettings(["company.view", "company.manage"]);

    expect(await screen.findByLabelText("Bank name")).toHaveValue(
      "Example Bank",
    );
    fireEvent.change(screen.getByLabelText("UPI ID"), {
      target: { value: "finance@upi" },
    });
    fireEvent.change(screen.getByLabelText("Bank name"), {
      target: { value: "Updated Bank" },
    });
    fireEvent.change(screen.getByLabelText("Account number"), {
      target: { value: "0000456789" },
    });
    fireEvent.change(screen.getByLabelText("IFSC"), {
      target: { value: "exAm0001234" },
    });
    fireEvent.change(screen.getByLabelText("Branch"), {
      target: { value: "" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Save payment details" }),
    );

    await waitFor(() => {
      expect(companySettingsMocks.updateSellerSettings).toHaveBeenCalledWith(
        "company-1",
        {
          upi_id: "finance@upi",
          bank_name: "Updated Bank",
          account_holder: "Example Private Limited",
          account_number: "0000456789",
          ifsc: "EXAM0001234",
          branch: null,
        },
      );
    });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Payment details saved.",
    );
  });

  it("blocks GSTIN/state mismatches and normalizes a website URL", async () => {
    companySettingsMocks.getProfile.mockResolvedValue(initialProfile);
    companySettingsMocks.getSellerSettings.mockResolvedValue(
      initialSellerSettings,
    );
    companySettingsMocks.getGstStates.mockResolvedValue(gstStates);
    companySettingsMocks.updateProfile.mockResolvedValue(undefined);
    renderSettings(["company.view", "company.manage"]);
    await screen.findByLabelText("Legal name");

    fireEvent.change(screen.getByLabelText("State"), {
      target: { value: "29" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Save company details" }),
    );
    expect(
      await screen.findByText(
        "The GSTIN state prefix must match the selected state.",
      ),
    ).toBeVisible();
    expect(companySettingsMocks.updateProfile).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("State"), {
      target: { value: "27" },
    });
    fireEvent.change(screen.getByLabelText("Website"), {
      target: { value: "www.example.org" },
    });
    fireEvent.blur(screen.getByLabelText("Website"));
    fireEvent.click(
      screen.getByRole("button", { name: "Save company details" }),
    );
    await waitFor(() => {
      expect(companySettingsMocks.updateProfile).toHaveBeenLastCalledWith(
        "company-1",
        expect.objectContaining({ website: "https://www.example.org" }),
      );
    });
  });

  it("keeps settings read-only without company.manage", async () => {
    companySettingsMocks.getProfile.mockResolvedValue(initialProfile);
    companySettingsMocks.getSellerSettings.mockResolvedValue(
      initialSellerSettings,
    );
    companySettingsMocks.getGstStates.mockResolvedValue(gstStates);
    renderSettings(["company.view"]);

    expect(await screen.findByLabelText("Legal name")).toBeDisabled();
    expect(
      screen.queryByRole("button", { name: "Save company details" }),
    ).not.toBeInTheDocument();
  });

  it("shows field validation errors returned by the company API", async () => {
    companySettingsMocks.getProfile.mockResolvedValue(initialProfile);
    companySettingsMocks.getSellerSettings.mockResolvedValue(
      initialSellerSettings,
    );
    companySettingsMocks.getGstStates.mockResolvedValue(gstStates);
    companySettingsMocks.updateProfile.mockRejectedValue(
      new ApiError({
        status: 422,
        message: "Company details are invalid.",
        errors: { legal_name: ["The legal name is already in use."] },
      }),
    );
    renderSettings(["company.view", "company.manage"]);
    await screen.findByLabelText("Legal name");
    fireEvent.click(
      screen.getByRole("button", { name: "Save company details" }),
    );

    expect(
      await screen.findByText("The legal name is already in use."),
    ).toBeVisible();
    expect(screen.getByLabelText("Legal name")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });
});
