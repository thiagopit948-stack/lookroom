const DEFAULT_SAFE_REDIRECT = '/conta';

/**
 * Sanitiza caminhos internos de redirecionamento pós-autenticação,
 * bloqueando ataques de Open Redirect (ex: `https://evil.com`, `//evil.com`, `/\evil.com`).
 */
export function sanitizeInternalRedirectPath(
  rawNext: string | null | undefined,
  fallback: string = DEFAULT_SAFE_REDIRECT,
): string {
  if (!rawNext || typeof rawNext !== 'string') {
    return fallback;
  }

  const trimmed = rawNext.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    trimmed.includes('\0')
  ) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, 'http://localhost');
    if (parsed.origin !== 'http://localhost') {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return fallback;
  }
}
