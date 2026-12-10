import { expect, test } from '@playwright/test';
import { addTransaction, isoDaysAgo, registerAndSignIn } from './helpers.js';

test.describe('personal workspace', () => {
  test('sign up, onboarding, transactions, filters and custom dashboard range', async ({ page }) => {
    await registerAndSignIn(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark'); // dark is the default

    // Onboarding: set the balance, skip the rest
    await page.getByLabel('Current balance (£)').fill('1000');
    await page.getByRole('button', { name: 'Save and continue' }).click();
    await expect(page.getByText(/set to £1,000.00/)).toBeVisible();
    await page.getByRole('button', { name: 'Skip setup' }).click();
    await page.waitForURL('**/dashboard');

    // A few transactions, one of them 60 days ago
    await addTransaction(page, { type: 'income', amount: '2500', note: 'Salary' });
    await addTransaction(page, { amount: '45.20', note: 'Weekly shop' });
    await addTransaction(page, { amount: '120', note: 'Concert tickets' });
    await addTransaction(page, { amount: '15', note: 'Old lunch', date: isoDaysAgo(60) });

    // Transactions: amount filter via the panel, shown as a removable chip
    await page.goto('/transactions');
    await expect(page.getByText('4 transactions')).toBeVisible();
    await page.getByRole('button', { name: /^Filters/ }).click();
    await page.getByLabel('Min amount (£)').fill('40');
    await page.getByLabel('Max amount (£)').fill('200');
    await page.getByRole('button', { name: 'Apply filters' }).click();
    await expect(page.getByText('2 transactions match')).toBeVisible();
    await expect(page.getByRole('button', { name: /Weekly shop/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Salary/ })).toHaveCount(0);
    await expect(page).toHaveURL(/min=40&max=200/);
    const exportHref = await page.getByRole('link', { name: 'Export CSV' }).getAttribute('href');
    expect(exportHref).toContain('minAmount=4000');

    // Remove the chip → everything again
    await page.getByRole('button', { name: /Remove filter: £40.00 – £200.00/ }).click();
    await expect(page.getByText('4 transactions')).toBeVisible();

    // Date range with a preset, and an invalid range is refused
    await page.getByRole('button', { name: /^Filters/ }).click();
    await page.getByLabel('From').fill('2026-12-10');
    await page.getByLabel('To').fill('2026-12-01');
    await expect(page.getByText('The "to" date is before the "from" date.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Apply filters' })).toBeDisabled();
    await page.getByRole('button', { name: 'This month' }).click();
    await page.getByRole('button', { name: 'Apply filters' }).click();
    await expect(page.getByText(/3 transactions match/)).toBeVisible(); // the 60-day-old lunch is outside

    // Dashboard custom range covering only the old lunch
    await page.goto('/dashboard');
    await page.getByRole('radio', { name: 'Custom' }).click();
    const range = page.getByRole('region', { name: 'Custom date range' });
    await range.getByLabel('From').fill(isoDaysAgo(61));
    await range.getByLabel('To').fill(isoDaysAgo(59));
    await expect(page.getByText('£15.00').first()).toBeVisible();
    await expect(page.getByText('Spent').first()).toBeVisible();
  });

  test('sign out from the rail', async ({ page }) => {
    await registerAndSignIn(page, { first: 'Sam' });
    await page.getByRole('button', { name: 'Skip setup' }).click();
    await page.getByRole('button', { name: 'Sign out' }).first().click();
    await page.waitForURL('**/login');
    await page.goto('/dashboard');
    await page.waitForURL('**/login');
  });
});
