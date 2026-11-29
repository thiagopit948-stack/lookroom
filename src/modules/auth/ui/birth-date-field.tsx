import { cn } from '@/lib/utils/cn';
import type { AppDictionary } from '@/i18n';
import { birthDateReferenceYear, MAX_DECLARED_AGE_YEARS, type BirthDateFields } from '../domain/birth-date';

const days = Array.from({ length: 31 }, (_, index) => index + 1);
const months = Array.from({ length: 12 }, (_, index) => index + 1);
const monthFormatter = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' });

interface BirthDateFieldProps {
  readonly id: string;
  readonly copy: AppDictionary['auth']['signUp'];
  readonly value: BirthDateFields;
  readonly onChange: (value: BirthDateFields) => void;
  readonly error?: string | undefined;
}

export function BirthDateField({ id, copy, value, onChange, error }: BirthDateFieldProps) {
  const year = birthDateReferenceYear();
  const years = Array.from({ length: MAX_DECLARED_AGE_YEARS + 2 }, (_, index) => year - index);
  const fields = [
    { key: 'day', label: copy.birthDayLabel, options: days },
    { key: 'month', label: copy.birthMonthLabel, options: months },
    { key: 'year', label: copy.birthYearLabel, options: years },
  ] as const;
  const describedBy = error ? `${id}-hint ${id}-error` : `${id}-hint`;

  return (
    <fieldset className="min-w-0 space-y-1.5">
      <legend className="text-sm font-semibold text-foreground">{copy.birthDateLabel}</legend>
      <p id={`${id}-hint`} className="text-xs text-muted">{copy.ageHint}</p>
      <div className="grid grid-cols-[1fr_1.35fr_1.1fr] gap-2">
        {fields.map(({ key, label, options }) => (
          <div key={key} className="min-w-0 space-y-1">
            <label className="block text-xs font-medium text-foreground" htmlFor={`${id}-${key}`}>{label}</label>
            <select
              id={`${id}-${key}`}
              name={`birth-${key}`}
              autoComplete={`bday-${key}`}
              required
              aria-describedby={describedBy}
              aria-invalid={Boolean(error) || undefined}
              className={cn(
                'min-h-11 w-full rounded-xl border bg-surface px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2',
                error ? 'border-red-500 focus-visible:outline-red-500' : 'border-subtle focus-visible:outline-brand-primary',
              )}
              value={value[key]}
              onChange={(event) => onChange({ ...value, [key]: event.target.value })}
            >
              <option value="" disabled>—</option>
              {options.map((option) => (
                <option key={option} value={option}>
                  {key === 'month' ? monthFormatter.format(new Date(Date.UTC(2000, option - 1))) : option}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
      {error ? <p id={`${id}-error`} role="alert" className="text-xs font-medium text-red-500">{error}</p> : null}
    </fieldset>
  );
}
