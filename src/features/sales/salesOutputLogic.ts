export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function isValidPhone(value: string): boolean {
  return value === "" || /^\+?[0-9]+$/.test(value);
}

export function isValidWhatsAppUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      url.hostname === "wa.me" &&
      /^\/\d/.test(url.pathname)
    );
  } catch {
    return false;
  }
}

export function maskOutputRecipient(value: string, channel: string): string {
  if (channel.toLowerCase() === "email") {
    const [local, domain] = value.split("@");
    if (domain) return `${local?.charAt(0) ?? "*"}***@${domain}`;
  }
  if (
    channel.toLowerCase() === "whatsapp" ||
    channel.toLowerCase() === "phone"
  ) {
    return value.length >= 2 ? `***${value.slice(-2)}` : "***";
  }
  return value;
}
