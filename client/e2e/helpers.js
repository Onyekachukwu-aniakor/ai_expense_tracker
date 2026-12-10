import { expect } from '@playwright/test';

export const PASSWORD = 'Sup3r-Secret!x';
export const uniqueEmail = (name) => `${name}+${Date.now()}${Math.floor(Math.random() * 1000)}@example.com`;
export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

/** Registers through the UI, follows the dev verification link and signs in. Lands on onboarding. */
export async function registerAndSignIn(page, { first = 'Ada', last = 'Lee' } = {}) {
  const email = uniqueEmail(first.toLowerCase());
  await page.goto('/register');
  await page.getByLabel('First name').fill(first);
  await page.getByLabel('Last name').fill(last);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
  await page.getByRole('link', { name: 'Verify my email' }).click();
  await expect(page.getByRole('heading', { name: 'Email verified' })).toBeVisible();
  await page.getByRole('link', { name: 'Sign in' }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('**/onboarding');
  return { email };
}

/** Adds a transaction through the drawer. */
export async function addTransaction(page, { type = 'expense', amount, note, date, categoryIndex = 1 }) {
  await page.getByRole('button', { name: 'Add transaction' }).first().click();
  const d = page.getByRole('dialog');
  if (type !== 'expense') await d.getByRole('radio', { name: type === 'income' ? 'Income' : 'Transfer' }).click();
  await d.locator('#tx-amount').fill(amount);
  await d.getByLabel('Description').fill(note);
  if (date) await d.getByLabel('Date').fill(date);
  if (type === 'expense') await d.getByLabel('Category').selectOption({ index: categoryIndex });
  await d.getByRole('button', { name: type === 'income' ? 'Add income' : 'Add expense' }).click();
  await expect(page.getByText(type === 'income' ? 'Income added' : 'Expense added').first()).toBeVisible();
}

export const isoDaysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  const pad = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
