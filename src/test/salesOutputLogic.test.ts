import { describe, expect, it } from "vitest";
import {
  isValidEmail,
  isValidPhone,
  isValidWhatsAppUrl,
  maskOutputRecipient,
} from "../features/sales/salesOutputLogic";

describe("sales output logic", () => {
  it("checks email and phone hints", () => {
    expect(isValidEmail("person@example.com")).toBe(true);
    expect(isValidEmail("person@")).toBe(false);
    expect(isValidPhone("")).toBe(true);
    expect(isValidPhone("+919876543210")).toBe(true);
    expect(isValidPhone("91-98765")).toBe(false);
  });

  it.each([
    ["https://wa.me/919876543210", true],
    ["https://example.com/919876543210", false],
    ["http://wa.me/919876543210", false],
    ["javascript:alert(1)", false],
    ["", false],
  ])("validates WhatsApp URL %s", (url, expected) => {
    expect(isValidWhatsAppUrl(url)).toBe(expected);
  });

  it("masks email and phone recipients", () => {
    expect(maskOutputRecipient("person@example.com", "email")).toBe(
      "p***@example.com",
    );
    expect(maskOutputRecipient("919876543210", "whatsapp")).toBe("***10");
    expect(maskOutputRecipient("invalid-email", "email")).toBe("invalid-email");
    expect(maskOutputRecipient("@example.com", "email")).toBe(
      "***@example.com",
    );
    expect(maskOutputRecipient("12", "phone")).toBe("***12");
    expect(maskOutputRecipient("1", "phone")).toBe("***");
    expect(maskOutputRecipient("value", "unknown")).toBe("value");
  });
});
