import { describe, expect, it, vi } from 'vitest';
import { calculateBirthDateAge } from '@/modules/auth/domain/birth-date';
import { onboardingInputSchema, signUpInputSchema } from '@/modules/auth/domain/schemas';
import { evaluateAgeEligibility } from '@/modules/auth/domain/types';

const november = new Date('2026-11-29T12:00:00Z');
const date = (day: string, month: string, year: string) => ({ day, month, year });

describe('Data de nascimento', () => {
  it.each([
    date('31', '4', '2008'), date('29', '2', '2007'), date('29', '2', '1900'),
    date('30', '11', '2026'), date('1', '1', '2027'), date('0', '1', '2008'),
    date('1', '13', '2008'), date('1.5', '1', '2008'), date('1', '', '2008'),
  ])('rejeita a data %j', (birthDate) => {
    expect(calculateBirthDateAge(birthDate, november)).toBeNull();
  });

  it('aceita 29 de fevereiro em ano bissexto e considera o aniversário ainda pendente em 28/02', () => {
    const leapBirthday = date('29', '2', '2008');
    expect(calculateBirthDateAge(date('29', '02', '2000'), november)).toBe(26);
    expect(calculateBirthDateAge(leapBirthday, new Date('2026-02-28T12:00:00Z'))).toBe(17);
    expect(calculateBirthDateAge(leapBirthday, new Date('2026-03-01T12:00:00Z'))).toBe(18);
  });

  it('considera o dia em São Paulo ao calcular a idade', () => {
    const birthday = date('29', '11', '2008');
    expect(calculateBirthDateAge(birthday, new Date('2026-11-29T02:59:59Z'))).toBe(17);
    expect(calculateBirthDateAge(birthday, new Date('2026-11-29T03:00:00Z'))).toBe(18);
  });

  it('aplica os limites de 13, 18 e 120 anos sem aceitar idade enviada pelo cliente', () => {
    vi.useFakeTimers();
    vi.setSystemTime(november);
    try {
      const input = { username: 'aurora', displayName: 'Aurora', acceptedTermsAndPrivacy: true };
      const signup = { ...input, email: 'aurora@example.com', password: 'StrongPassword123' };
      expect(signUpInputSchema.safeParse({ ...signup, birthDate: date('30', '11', '2013') }).success).toBe(false);
      const justThirteen = signUpInputSchema.parse({ ...signup, birthDate: date('29', '11', '2013') });
      expect(justThirteen.declaredAgeYears).toBe(13);
      expect(justThirteen).not.toHaveProperty('birthDate');
      const age = (day: string) => onboardingInputSchema.parse({ ...input, birthDate: date(day, '11', '2008') }).declaredAgeYears;
      expect(evaluateAgeEligibility(age('30')).declaredTier).toBe('minor_protected_13_17');
      expect(evaluateAgeEligibility(age('29')).declaredTier).toBe('adult_18_plus');
      expect(evaluateAgeEligibility(age('29')).canAccessRealMoneyPurchases).toBe(false);
      expect(onboardingInputSchema.parse({ ...input, birthDate: date('30', '11', '1905') }).declaredAgeYears).toBe(120);
      expect(onboardingInputSchema.safeParse({ ...input, birthDate: date('29', '11', '1905') }).success).toBe(false);
      expect(signUpInputSchema.safeParse({ ...signup, declaredAgeYears: 18 }).success).toBe(false);
      expect(onboardingInputSchema.safeParse({ ...input, birthDate: date('29', '11', '2013'), declaredAgeYears: 18 }).success).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
