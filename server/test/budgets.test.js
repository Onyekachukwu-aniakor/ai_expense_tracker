import { describe, expect, it } from 'vitest';
import { Budget } from '../src/models/index.js';
import { firstCategory, signUp, today } from './helpers.js';

describe('budgets and alerts', () => {
  it('shows progress and sends the 80% alert once per period', async () => {
    const u = await signUp({ first: 'Fay' });
    const cat = await firstCategory(u);
    const b = await u.agent.post(`${u.W}/budgets`).send({ period: 'monthly', amount: 10000 });
    expect(b.status).toBe(201);
    const spend = (amount) => u.agent.post(`${u.W}/transactions`).send({ type: 'expense', amount, date: today(), categoryId: cat.id });
    expect((await spend(5000)).body.alertsTriggered).toEqual(['income_exceeded']); // no income yet
    expect((await spend(3500)).body.alertsTriggered).toContain('budget_warning');
    expect((await spend(100)).body.alertsTriggered).not.toContain('budget_warning'); // not repeated
    const { budgets } = (await u.agent.get(`${u.W}/budgets`)).body;
    expect(budgets[0]).toMatchObject({ spent: 8600, remaining: 1400, percentUsed: 86 });
  });

  it('refuses a duplicate budget for the same category and period', async () => {
    const u = await signUp({ first: 'Gus' });
    const cat = await firstCategory(u);
    await u.agent.post(`${u.W}/budgets`).send({ categoryId: cat.id, period: 'weekly', amount: 3000 });
    const dup = await u.agent.post(`${u.W}/budgets`).send({ categoryId: cat.id, period: 'weekly', amount: 4000 });
    expect(dup.status).toBe(409);
  });

  it('supports daily budgets', async () => {
    const u = await signUp({ first: 'Hal' });
    const res = await u.agent.post(`${u.W}/budgets`).send({ period: 'daily', amount: 2000 });
    expect(res.body.budget).toMatchObject({ period: 'daily', amount: 2000 });
  });

  it('rolls unspent budget into the next period', async () => {
    const u = await signUp({ first: 'Ivy' });
    const cat = await firstCategory(u);
    const created = (await u.agent.post(`${u.W}/budgets`).send({ categoryId: cat.id, period: 'monthly', amount: 10000, rollover: true })).body.budget;
    // Start the budget two months ago; spend £40 last month.
    const start = new Date();
    start.setMonth(start.getMonth() - 2, 1);
    start.setHours(0, 0, 0, 0);
    await Budget.updateOne({ _id: created.id }, { startDate: start });
    const last = new Date();
    last.setMonth(last.getMonth() - 1, 10);
    await u.agent.post(`${u.W}/transactions`).send({ type: 'expense', amount: 4000, date: last.toISOString().slice(0, 10), categoryId: cat.id });

    const b = (await u.agent.get(`${u.W}/budgets/${created.id}`)).body.budget;
    // two months ago: £100 unspent → carry £100; last month: £100 + £100 − £40 → carry £160
    expect(b.rolledOver).toBe(16000);
    expect(b.available).toBe(26000);
  });
});
