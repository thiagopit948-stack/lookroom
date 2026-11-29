export interface BirthDateFields {
  readonly day: string;
  readonly month: string;
  readonly year: string;
}

export const EMPTY_BIRTH_DATE: BirthDateFields = { day: '', month: '', year: '' };
export const MAX_DECLARED_AGE_YEARS = 120;

// A virada do dia deve ser a mesma no navegador e no servidor.
const calendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  calendar: 'gregory',
  numberingSystem: 'latn',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function calendarDate(now: Date) {
  const parts = calendar.formatToParts(now);
  const read = (type: 'year' | 'month' | 'day') => Number(parts.find(part => part.type === type)?.value);
  return { year: read('year'), month: read('month'), day: read('day') };
}

export function birthDateReferenceYear(now = new Date()): number {
  return calendarDate(now).year;
}

export function calculateBirthDateAge(birthDate: BirthDateFields, now = new Date()): number | null {
  if (!/^\d{1,2}$/.test(birthDate.day) || !/^\d{1,2}$/.test(birthDate.month) ||
      !/^[1-9]\d{3}$/.test(birthDate.year)) return null;

  const day = Number(birthDate.day);
  const month = Number(birthDate.month);
  const year = Number(birthDate.year);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month ||
      date.getUTCDate() !== day) return null;

  const today = calendarDate(now);
  const birthdayPending = month > today.month || (month === today.month && day > today.day);
  const age = today.year - year - Number(birthdayPending);
  return age >= 0 ? age : null;
}
