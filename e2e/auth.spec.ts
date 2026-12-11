import { expect, test } from '@playwright/test';

test.describe('Authentication, protected route guard, and live-DB RBAC UI', () => {
  test('redirects unauthenticated visitor from /protected to /login, registers, probes RBAC, and signs out', async ({
    page
  }) => {
    await page.goto('/protected');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'Sign in to your account' })).toBeVisible();

    await page.getByRole('link', { name: 'Create an account' }).click();
    await expect(page).toHaveURL(/\/register$/);
    await expect(page.getByRole('heading', { name: 'Create an account' })).toBeVisible();

    const uniqueEmail = `resident.${Date.now()}@p39-bucuresti.local`;
    await page.getByLabel('Email address').fill(uniqueEmail);
    await page.getByLabel('Password').fill('ResidentStrongPass!2026');
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page).toHaveURL(/\/protected$/);
    await expect(
      page.getByRole('heading', { name: 'Protected session & role verification' })
    ).toBeVisible();
    await expect(page.getByTestId('session-email')).toHaveText(uniqueEmail);
    await expect(page.getByTestId('session-role')).toHaveText('visitor');

    await page.getByRole('button', { name: 'Check visitor route' }).click();
    await expect(page.getByTestId('probe-status-visitor')).toContainText('200');

    await page.getByRole('button', { name: 'Check admin route' }).click();
    await expect(page.getByTestId('probe-status-admin')).toContainText('403');

    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('signs in with seeded curator account and verifies curator tier access', async ({
    page
  }) => {
    await page.goto('/login');
    await page.getByLabel('Email address').fill('curator.e2e@p39-bucuresti.local');
    await page.getByLabel('Password').fill('CuratorE2ePassword!2026');
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL(/\/protected$/);
    await expect(page.getByTestId('session-role')).toHaveText('curator');

    await page.getByRole('button', { name: 'Check curator route' }).click();
    await expect(page.getByTestId('probe-status-curator')).toContainText('200');
  });
});
