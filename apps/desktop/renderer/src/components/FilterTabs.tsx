import type { ReactNode } from 'react';

interface FilterTabsProps<Id extends string> {
  ariaLabel: string;
  className: string;
  tabClassName: string;
  countClassName: string;
  testIdPrefix: string;
  options: readonly { id: Id; label: string }[];
  value: Id;
  counts: Readonly<Record<Id, number>>;
  onChange: (id: Id) => void;
  children?: ReactNode;
}

export function FilterTabs<Id extends string>({
  ariaLabel,
  className,
  tabClassName,
  countClassName,
  testIdPrefix,
  options,
  value,
  counts,
  onChange,
  children,
}: FilterTabsProps<Id>) {
  return (
    <div className={className} role="tablist" aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          role="tab"
          aria-selected={value === option.id}
          className={`${tabClassName}${value === option.id ? ' is-active' : ''}`}
          onClick={() => onChange(option.id)}
          data-testid={`${testIdPrefix}${option.id}`}
        >
          {option.label}
          <span className={countClassName}>{counts[option.id]}</span>
        </button>
      ))}
      {children}
    </div>
  );
}
