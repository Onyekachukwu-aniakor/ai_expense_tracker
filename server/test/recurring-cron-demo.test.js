import { describe, expect, it } from 'vitest';
import { agent, anon, firstCategory, signUp } from './helpers.js';

const isoDaysFromNow = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

describe('recurring transactions', () => {
  it('posts missed occurrences, skips and pauses', async () => {
    const u = await signUp({ first: 'Rex' });
    const past = new Date();
    past.setMonth(past.getMonth() - 2);
    const income = await firstCategory(u, 'income');
    const rule = await u.agent.post(`${u.W}/recurring`).send({ type: 'income', amount: 100000, frequency: 'monthly', startDate: past.toISOString().slice(0, 10), categoryId: income.id, note: 'Retainer' });
    expect(rule.body.posted).toBe(3);
    expect((await u.agent.get(`${u.W}/transactions?search=Retainer`)).body.total).toBe(3);

    const weekly = (await u.agent.post(`${u.W}/recurring`).send({ type: 'income', amount: 500, frequency: 'weekly', startDate: isoDaysFromNow(10), note: 'Future' })).body.rule;
    const skipped = (await u.agent.post(`${u.W}/recurring/${weekly.id}/skip`)).body.rule;
    expect(new Date(skipped.nextRunAt) - new Date(weekly.nextRunAt)).toBe(7 * 86_400_000);
    expect((await u.agent.post(`${u.W}/recurring/${weekly.id}/pause`).send({ paused: true })).body.rule.paused).toBe(true);
  });
});

describe('daily cron', () => {
  it('needs the secret', async () => {
    expect((await anon().post('/api/cron/daily')).status).toBe(401);
  });

  it('sends "due in 3 days" alerts and weekly summaries, once', async () => {
    const u = await signUp({ first: 'Cy' });
    const cat = await firstCategory(u);
    await u.agent.post(`${u.W}/recurring`).send({ type: 'expense', amount: 99500, frequency: 'monthly', startDate: isoDaysFromNow(3), categoryId: cat.id, note: 'Rent' });
    const run = () => anon().post('/api/cron/daily?weekly=1').set('x-cron-secret', 'test-cron-secret');
    const first = (await run()).body;
    expect(first.upcomingBillAlerts).toBeGreaterThanOrEqual(1);
    expect(first.weeklySummaries).toBeGreaterThanOrEqual(1);
    const second = (await run()).body;
    expect(second.upcomingBillAlerts).toBe(0);
    expect(second.weeklySummaries).toBe(0);
    const notes = (await u.agent.get(`${u.W}/notifications`)).body.notifications;
    expect(notes.some((n) => n.type === 'bill_upcoming')).toBe(true);
  });
});

describe('demo', () => {
  it('starts in the company as Finance and switches roles', async () => {
    const d = agent();
    const start = await d.post('/api/demo/start');
    expect(start.status).toBe(201);
    expect(start.body.user.demoRole).toBe('finance');
    const company = start.body.workspaces.find((w) => w.type === 'company');
    const inbox = (await d.get(`/api/w/${company.id}/approvals`)).body.items;
    expect(inbox.filter((i) => i.step === 'finance').length).toBeGreaterThanOrEqual(3);

    const lm = await d.post('/api/demo/switch-role').send({ role: 'line_manager' });
    expect(lm.body.user.firstName).toBe('Priya');
    expect((await d.get(`/api/w/${company.id}/approvals`)).body.items.every((i) => i.step === 'manager')).toBe(true);

    const member = await d.post('/api/demo/switch-role').send({ role: 'member' });
    const own = (await d.get(`/api/w/${company.id}/transactions`)).body.transactions;
    expect(own.every((t) => t.createdBy.id === member.body.user.id)).toBe(true);

    expect((await d.post(`/api/w/${company.id}/transfer-ownership`).send({ userId: member.body.user.id })).status).toBe(403);
  });

  it('real users cannot switch demo role', async () => {
    const u = await signUp({ first: 'Real' });
    expect((await u.agent.post('/api/demo/switch-role').send({ role: 'finance' })).status).toBe(400);
  });
});
