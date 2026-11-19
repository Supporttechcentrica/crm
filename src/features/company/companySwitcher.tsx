export interface CompanySwitchOption {
  id: string;
  label: string;
  gstin?: string | null;
}

interface CompanySwitcherProps {
  options: CompanySwitchOption[];
  value: string;
  onChange: (companyId: string) => void;
}

export function CompanySwitcher({
  options,
  value,
  onChange,
}: CompanySwitcherProps) {
  const selectedCompany = options.find((option) => option.id === value);

  return (
    <label className="company-switcher">
      <span>Company</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
      {selectedCompany?.gstin ? (
        <small className="company-gstin">{selectedCompany.gstin}</small>
      ) : null}
    </label>
  );
}
