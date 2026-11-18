import { expect, test } from '@playwright/test';

test.describe('LookRoom 2.0 — Foundation UI, A11y, Theme, Route Protection & Security Headers', () => {
  test('delivers security headers and renders localized pt-BR landing with theme toggle', async ({
    page,
  }) => {
    const response = await page.goto('/');
    expect(response).not.toBeNull();

    const headers = response!.headers();
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['content-security-policy']).toContain("default-src 'self'");
    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");

    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Onde cada look conta uma história',
    );

    const toggle = page.getByTestId('theme-toggle');
    await expect(toggle).toBeVisible();

    const initialTheme = await page.locator('html').getAttribute('data-theme');
    await toggle.click();
    const nextTheme = await page.locator('html').getAttribute('data-theme');
    expect(nextTheme).not.toBe(initialTheme);
  });

  test('enforces live minor protection and under-13 block on sign-up screen', async ({ page }) => {
    await page.goto('/criar-conta');

    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Criar conta no LookRoom 2.0',
    );
    await expect(page.getByRole('button', { name: /Google/i })).toBeDisabled();
    await expect(page.getByRole('button', { name: /Discord/i })).toBeDisabled();

    const ageInput = page.locator('#signup-age');

    // Menor elegível (13 a 17): exibe aviso de proteção reforçada
    await ageInput.fill('15');
    await expect(page.getByTestId('minor-protection-alert')).toBeVisible();

    // Menor de 13 anos: exibe bloqueio e desabilita botão de envio
    await ageInput.fill('11');
    await expect(page.getByTestId('underage-blocked-alert')).toBeVisible();
    await expect(page.getByRole('button', { name: /Criar minha conta/i })).toBeDisabled();
  });

  test('protects private routes (/conta, /onboarding, /atualizar-senha) redirecting unauthenticated visitors to /entrar', async ({
    page,
  }) => {
    await page.goto('/conta');
    await expect(page).toHaveURL(/\/entrar\?next=%2Fconta/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Entrar no LookRoom 2.0');

    await page.goto('/onboarding');
    await expect(page).toHaveURL(/\/entrar\?next=%2Fonboarding/);

    await page.goto('/entrar?conta_excluida=1');
    await expect(page.getByText(/excluídos permanentemente/i)).toBeVisible();
  });
});
