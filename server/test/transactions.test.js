import { beforeAll, describe, expect, it } from 'vitest';
import { firstCategory, signUp } from './helpers.js';

describe('transactions (individual workspace)', () => {
  let u;
  let food;
  let salary;
  let savings;

  beforeAll(async () => {
    u = await signUp({ first: 'Eve' });
    food = await firstCategory(u, 'expense', 'Food & Groceries');
    salary = await firstCategory(u, 'income', 'Salary');
    savings = (await u.agent.post(`${u.W}/accounts`).send({ name: 'Savings', type: 'savings', openingBalance: 100000 })).body.account;
    const add = (body) => u.agent.post(`${u.W}/transactions`).send(body);
    await add({ type: 'income', amount: 250000, date: '2026-10-01', categoryId: salary.id, note: 'Salary Oct' });
    await add({ type: 'expense', amount: 4520, date: '2026-10-05', categoryId: food.id, note: 'Tesco', tags: ['groceries'] });
    await add({ type: 'expense', amount: 12000, date: '2026-11-02', categoryId: food.id, note: 'Big shop', tags: ['groceries', 'party'] });
    await add({ type: 'expense', amount: 900, date: '2026-11-03', categoryId: food.id, note: 'Coffee', accountId: savings.id });
    await add({ type: 'transfer', amount: 5000, date: '2026-11-04', accountId: savings.id, toAccountId: (await u.agent.get(`${u.W}/accounts`)).body.accounts[0].id, note: 'Move' });
  });

  const list = (qs) => u.agent.get(`${u.W}/transactions?${qs}`).then((r) => r.body);

  it('lists with totals and pagination', async () => {
    const body = await list('limit=2');
    expect(body.total).toBe(5);
    expect(body.transactions).toHaveLength(2);
    expect(body.totalPages).toBe(3);
  });

  it('filters by date range (inclusive)', async () => {
    expect((await list('from=2026-11-01&to=2026-11-03')).total).toBe(2);
    expect((await list('to=2026-10-31')).total).toBe(2);
  });

  it('filters by amount range in pence', async () => {
    const body = await list('minAmount=1000&maxAmount=20000');
    expect(body.transactions.map((t) => t.note).sort()).toEqual(['Big shop', 'Move', 'Tesco']);
  });

  it('filters by type, tag, account and search', async () => {
    expect((await list('type=expense')).total).toBe(3);
    expect((await list('tag=party')).transactions.map((t) => t.note)).toEqual(['Big shop']);
    expect((await list(`accountId=${savings.id}`)).total).toBe(2); // the coffee and the transfer out
    expect((await list('search=shop')).transactions[0].note).toBe('Big shop');
  });

  it('sorts by amount', async () => {
    const body = await list('sort=-amount&type=expense');
    expect(body.transactions.map((t) => t.amount)).toEqual([12000, 4520, 900]);
  });

  it('suggests tags', async () => {
    expect((await u.agent.get(`${u.W}/transactions/tags`)).body.tags).toEqual(['groceries', 'party']);
  });

  it('computes account balances from transactions', async () => {
    const { accounts } = (await u.agent.get(`${u.W}/accounts`)).body;
    expect(accounts.find((a) => a.name === 'Savings').balance).toBe(100000 - 900 - 5000);
  });

  it('edits, soft-deletes and restores', async () => {
    const tx = (await list('search=Coffee')).transactions[0];
    expect((await u.agent.patch(`${u.W}/transactions/${tx.id}`).send({ amount: 950 })).body.transaction.amount).toBe(950);
    await u.agent.delete(`${u.W}/transactions/${tx.id}`);
    expect((await list('search=Coffee')).total).toBe(0);
    await u.agent.post(`${u.W}/transactions/${tx.id}/restore`);
    expect((await list('search=Coffee')).total).toBe(1);
  });

  it('exports filtered CSV with a formula-safe description', async () => {
    await u.agent.post(`${u.W}/transactions`).send({ type: 'expense', amount: 100, date: '2026-11-05', categoryId: food.id, note: '=HYPERLINK("x")' });
    const res = await u.agent.get(`${u.W}/export/transactions.csv?from=2026-11-01`);
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    expect(res.text).toContain('Big shop');
    expect(res.text).not.toContain('Tesco'); // outside the date filter
    expect(res.text).toContain(`"'=HYPERLINK(""x"")"`);
  });

  it("can't see another user's workspace", async () => {
    const other = await signUp({ first: 'Mal' });
    expect((await other.agent.get(`${u.W}/transactions`)).status).toBe(404);
  });

  it('validates input', async () => {
    const bad = await u.agent.post(`${u.W}/transactions`).send({ type: 'expense', amount: 12.5, date: 'x' });
    expect(bad.status).toBe(400);
    expect(bad.body.details.length).toBeGreaterThan(0);
  });
});
