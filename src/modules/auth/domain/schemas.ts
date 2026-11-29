import { z } from 'zod';
import { calculateBirthDateAge, MAX_DECLARED_AGE_YEARS } from './birth-date';
import { MIN_SOCIAL_ELIGIBILITY_AGE } from './types';

export const CURRENT_TERMS_VERSION = 'v1.0-2026-11' as const;
export const ACCOUNT_DELETION_CONFIRMATION_PHRASE = 'EXCLUIR MINHA CONTA' as const;

export const RESERVED_USERNAMES = new Set<string>([
  'admin',
  'administrator',
  'root',
  'moderator',
  'mod',
  'support',
  'suporte',
  'lookroom',
  'lookshop',
  'official',
  'oficial',
  'sistema',
  'system',
  'staff',
  'security',
  'seguranca',
  'api',
  'auth',
  'settings',
  'configuracoes',
  'explorar',
  'explore',
  'plus',
]);

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'O nome de usuário deve ter pelo menos 3 caracteres.')
  .max(24, 'O nome de usuário deve ter no máximo 24 caracteres.')
  .regex(
    /^[a-z0-9_]+$/,
    'Use apenas letras minúsculas sem acento, números e sublinhado (_).',
  )
  .refine((val) => !RESERVED_USERNAMES.has(val), {
    message: 'Este nome de usuário é reservado pela plataforma.',
  });

export const displayNameSchema = z
  .string()
  .trim()
  .min(2, 'O nome de exibição deve ter pelo menos 2 caracteres.')
  .max(40, 'O nome de exibição deve ter no máximo 40 caracteres.');

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'Endereço de e-mail excede o limite permitido.')
  .pipe(z.email('Informe um endereço de e-mail válido.'));

export const strongPasswordSchema = z
  .string()
  .min(10, 'A senha deve ter no mínimo 10 caracteres.')
  .max(128, 'A senha deve ter no máximo 128 caracteres.')
  .regex(/[A-Za-z]/, 'A senha deve conter pelo menos uma letra.')
  .regex(/[0-9]/, 'A senha deve conter pelo menos um número.');

const invalidBirthDate = 'Selecione uma data de nascimento válida.';

const birthDateSchema = z
  .strictObject({
    day: z.string({ error: invalidBirthDate }),
    month: z.string({ error: invalidBirthDate }),
    year: z.string({ error: invalidBirthDate }),
  }, { error: invalidBirthDate })
  .transform((birthDate, ctx) => {
    const age = calculateBirthDateAge(birthDate);
    if (age === null || age > MAX_DECLARED_AGE_YEARS) {
      ctx.addIssue({ code: 'custom', message: invalidBirthDate });
      return z.NEVER;
    }
    if (age < MIN_SOCIAL_ELIGIBILITY_AGE) {
      ctx.addIssue({
        code: 'custom',
        message: `É necessário ter pelo menos ${MIN_SOCIAL_ELIGIBILITY_AGE} anos para criar uma conta no LookRoom.`,
      });
      return z.NEVER;
    }
    return age;
  });

export const signUpInputSchema = z
  .object({
    username: usernameSchema,
    displayName: displayNameSchema,
    email: emailSchema,
    password: strongPasswordSchema,
    birthDate: birthDateSchema,
    acceptedTermsAndPrivacy: z.literal(true, {
      error: 'Você precisa aceitar os Termos de Uso e a Política de Privacidade.',
    }),
  })
  .strict()
  .transform(({ birthDate, ...data }) => ({ ...data, declaredAgeYears: birthDate }));

export const onboardingInputSchema = z
  .object({
    username: usernameSchema,
    displayName: displayNameSchema,
    birthDate: birthDateSchema,
    acceptedTermsAndPrivacy: z.literal(true, {
      error: 'Você precisa aceitar os Termos de Uso e a Política de Privacidade.',
    }),
  })
  .strict()
  .transform(({ birthDate, ...data }) => ({ ...data, declaredAgeYears: birthDate }));

export const signInInputSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1, 'Informe sua senha.').max(128),
    nextPath: z.string().max(256).optional(),
  })
  .strict();

export const passwordResetRequestSchema = z
  .object({
    email: emailSchema,
  })
  .strict();

export const passwordUpdateSchema = z
  .object({
    password: strongPasswordSchema,
    confirmPassword: z.string().min(1, 'Confirme a nova senha.').max(128),
  })
  .strict()
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'A confirmação de senha não coincide.',
  });

export const deleteAccountInputSchema = z
  .object({
    currentPassword: z.string().min(1, 'Informe sua senha atual para confirmar.').max(128),
    confirmationPhrase: z.literal(ACCOUNT_DELETION_CONFIRMATION_PHRASE, {
      error: `Digite exatamente "${ACCOUNT_DELETION_CONFIRMATION_PHRASE}" para confirmar a exclusão permanente.`,
    }),
  })
  .strict();

export type SignUpInput = z.input<typeof signUpInputSchema>;
export type OnboardingInput = z.input<typeof onboardingInputSchema>;
export type SignInInput = z.infer<typeof signInInputSchema>;
export type PasswordResetRequestInput = z.infer<typeof passwordResetRequestSchema>;
export type PasswordUpdateInput = z.infer<typeof passwordUpdateSchema>;
export type DeleteAccountInput = z.infer<typeof deleteAccountInputSchema>;
