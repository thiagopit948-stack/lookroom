import { DEFAULT_LOCALE, isSupportedLocale, type SupportedLocale } from './config';
import { ptBRDictionary, type AppDictionary } from './dictionaries/pt-BR';

const dictionaries: Record<SupportedLocale, () => Promise<AppDictionary>> = {
  'pt-BR': async () => ptBRDictionary,
};

export async function getDictionary(localeInput?: string): Promise<AppDictionary> {
  const resolvedLocale: SupportedLocale =
    localeInput && isSupportedLocale(localeInput) ? localeInput : DEFAULT_LOCALE;

  return dictionaries[resolvedLocale]();
}

export { DEFAULT_LOCALE, SUPPORTED_LOCALES, type SupportedLocale } from './config';
export type { AppDictionary } from './dictionaries/pt-BR';
