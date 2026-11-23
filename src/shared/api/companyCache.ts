const companyCaches = new Set<CompanyScopedCache>();

export function clearAllCompanyCaches(): void {
  for (const cache of companyCaches) {
    cache.clear();
  }
}

export function switchAllCompanyCaches(companyId: string): void {
  for (const cache of companyCaches) {
    cache.switchTo(companyId);
  }
}

export class CompanyScopedCache {
  private activeCompanyId: string | null;
  private readonly values = new Map<string, unknown>();

  constructor(initialCompanyId: string | null = null) {
    this.activeCompanyId = initialCompanyId;
    companyCaches.add(this);
  }

  switchTo(companyId: string): void {
    if (this.activeCompanyId !== companyId) {
      this.values.clear();
      this.activeCompanyId = companyId;
    }
  }

  isActive(companyId: string): boolean {
    return this.activeCompanyId === companyId;
  }

  get<T>(companyId: string, key: string): T | undefined {
    if (!this.isActive(companyId)) {
      return undefined;
    }
    return this.values.get(key) as T | undefined;
  }

  set(companyId: string, key: string, value: unknown): boolean {
    if (!this.isActive(companyId)) {
      return false;
    }
    this.values.set(key, value);
    return true;
  }

  clear(): void {
    this.values.clear();
    this.activeCompanyId = null;
  }
}
