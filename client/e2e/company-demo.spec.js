import { expect, test } from '@playwright/test';
import { PNG } from './helpers.js';

test.describe('company demo', () => {
  test('roles, approvals, receipts and a Finance reversal', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Know where every pound goes.' })).toBeVisible();
    await page.getByRole('button', { name: /Try the demo/ }).first().click();
    await page.waitForURL('**/dashboard');
    await expect(page.getByRole('radio', { name: 'Finance', checked: true })).toBeVisible();
    await expect(page.getByText('Awaiting approval')).toBeVisible();

    // Line manager approves a team expense
    await page.getByRole('radio', { name: 'Line manager' }).click();
    await page.waitForURL('**/approvals');
    await expect(page.getByRole('heading', { name: 'Train to Manchester' })).toBeVisible();
    await page.getByRole('button', { name: 'Approve & send to Finance' }).click();
    await expect(page.getByText('Approved — sent to Finance')).toBeVisible();

    // Member fixes a returned claim by attaching a receipt (camera input)
    await page.getByRole('radio', { name: 'Member' }).click();
    await page.waitForURL('**/transactions');
    await page.getByRole('button', { name: /Taxi — Heathrow/ }).click();
    const drawer = page.getByRole('dialog');
    await drawer.getByLabel('Take a photo of the receipt').setInputFiles({ name: 'taxi.png', mimeType: 'image/png', buffer: PNG });
    await expect(drawer.getByRole('link', { name: /Open receipt/ })).toBeVisible();
    await drawer.getByRole('button', { name: 'Save & resubmit' }).click();
    await expect(page.getByText('Submitted. Waiting for Finance.')).toBeVisible();

    // Member filters to their pending claims
    await page.getByRole('radio', { name: 'Pending' }).click();
    await expect(page).toHaveURL(/status=pending/);
    await expect(page.getByRole('button', { name: /Taxi — Heathrow/ })).toBeVisible();

    // Finance approves it (receipt visible) and reverses another expense
    await page.getByRole('radio', { name: 'Finance' }).click();
    await page.waitForURL('**/dashboard');
    await page.goto('/approvals');
    await page.getByRole('button', { name: /Taxi — Heathrow/ }).click();
    await expect(page.getByRole('link', { name: /Open receipt/ })).toBeVisible();
    await page.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(page.getByText('Approved', { exact: true }).first()).toBeVisible();

    await page.goto('/transactions?status=approved');
    await page.getByRole('button', { name: /Brand photoshoot/ }).click();
    await page.getByRole('button', { name: 'Reverse this expense…' }).click();
    await page.getByRole('dialog').getByLabel('Amount to reverse (£)').fill('500');
    await page.getByRole('dialog').getByLabel('Reason').fill('Supplier refund');
    await page.getByRole('dialog').getByRole('button', { name: 'Create reversal' }).click();
    await expect(page.getByText(/Reversed £500.00/)).toBeVisible();

    // Filter by submitter (company filter)
    await page.goto('/transactions');
    await page.getByRole('button', { name: /^Filters/ }).click();
    await page.getByLabel('Submitted by').selectOption({ label: 'Tom Ellis' });
    await page.getByRole('button', { name: 'Apply filters' }).click();
    await expect(page.getByRole('button', { name: 'Remove filter: By Tom Ellis' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Taxi — Heathrow/ })).toBeVisible();
  });
});
