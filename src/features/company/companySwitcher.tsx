export interface CompanySwitchOption {
  id: string;
  label: string;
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
    </label>
  );
}
