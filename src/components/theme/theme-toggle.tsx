'use client';

import { Moon, Sun } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { useTheme } from './theme-provider';

export interface ThemeToggleProps {
  readonly switchToDarkLabel: string;
  readonly switchToLightLabel: string;
  readonly lightShortLabel: string;
  readonly darkShortLabel: string;
}

const emptySubscribe = () => () => {};

export function ThemeToggle({
  switchToDarkLabel,
  switchToLightLabel,
  lightShortLabel,
  darkShortLabel,
}: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme();
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const effectiveTheme = isHydrated ? theme : 'light';
  const isDark = effectiveTheme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? switchToLightLabel : switchToDarkLabel}
      data-testid="theme-toggle"
      className="inline-flex items-center gap-2 rounded-xl border border-subtle bg-elevated px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:border-brand-secondary/50"
    >
      {isDark ? (
        <>
          <Sun className="h-4 w-4 text-accent-coin" aria-hidden="true" />
          <span>{lightShortLabel}</span>
        </>
      ) : (
        <>
          <Moon className="h-4 w-4 text-brand-secondary" aria-hidden="true" />
          <span>{darkShortLabel}</span>
        </>
      )}
    </button>
  );
}
