import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { SkipLink } from '@/components/layout/skip-link';
import { ThemeProvider } from '@/components/theme/theme-provider';
import { DEFAULT_LOCALE, getDictionary } from '@/i18n';
import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  const dict = await getDictionary(DEFAULT_LOCALE);

  return {
    title: dict.meta.title,
    description: dict.meta.description,
  };
}

export interface RootLayoutProps {
  readonly children: ReactNode;
}

export default async function RootLayout({ children }: RootLayoutProps) {
  const dict = await getDictionary(DEFAULT_LOCALE);

  return (
    <html lang={DEFAULT_LOCALE} suppressHydrationWarning>
      <body className="min-h-screen bg-canvas text-foreground antialiased selection:bg-brand-primary/20 selection:text-brand-primary">
        <ThemeProvider>
          <SkipLink label={dict.a11y.skipToContent} />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
