import { beforeAll, describe, expect, it } from 'vitest';
import { firstCategory, join, signUp, today, uploadReceipt } from './helpers.js';

describe('company workspace', () => {
  let owner;
  let fin;
  let mgr;
  let emp;
  let travel;
  let account;

  beforeAll(async () => {
    owner = await signUp({ first: 'Olga', type: 'company', companyName: 'Acme Ltd' });
    const cc = (await owner.agent.post(`${owner.W}/cost-centres`).send({ name: 'Marketing' })).body.costCentre;
    fin = await join(owner, { first: 'Fred', role: 'finance' });
    mgr = await join(owner, { first: 'Mona', role: 'member', defaultCostCentreId: cc.id });
    emp = await join(owner, { first: 'Eli', role: 'member', lineManagerId: mgr.user.id, defaultCostCentreId: cc.id });
    travel = await firstCategory(owner, 'expense', 'Transport');
    account = (await owner.agent.get(`${owner.W}/accounts`)).body.accounts[0];
  });

  const submit = (u, body) => u.agent.post(`${u.W}/transactions`).send({ type: 'expense', date: today(), categoryId: travel.id, ...body });

  describe('members and invites', () => {
    it('lists members with line managers; members cannot see the list', async () => {
      const { members } = (await owner.agent.get(`${owner.W}/members`)).body;
      expect(members).toHaveLength(4);
      expect(members.find((m) => m.userId === emp.user.id).lineManagerName).toMatch(/Mona/);
      expect((await emp.agent.get(`${owner.W}/members`)).status).toBe(403);
    });
    it('only the invited email can accept an invite', async () => {
      const stranger = await signUp({ first: 'Sid' });
      const inv = await owner.agent.post(`${owner.W}/invites`).send({ email: 'someone@example.com', role: 'member' });
      const res = await stranger.agent.post(`/api/invites/${inv.body.dev.token}/accept`);
      expect(res.body.code).toBe('WRONG_ACCOUNT');
    });
    it('prevents line-manager loops', async () => {
      const m = (await owner.agent.get(`${owner.W}/members`)).body.members.find((x) => x.userId === mgr.user.id);
      expect((await owner.agent.patch(`${owner.W}/members/${m.id}`).send({ lineManagerId: emp.user.id })).status).toBe(400);
    });
  });

  describe('approvals', () => {
    it('line manager → Finance, with return and resubmit', async () => {
      const receipt = await uploadReceipt(emp);
      const tx = (await submit(emp, { amount: 3850, note: 'Taxi', paidBy: 'personal', receipt: { uploadId: receipt } })).body.transaction;
      expect(tx).toMatchObject({ status: 'pending_manager', currentApproverId: mgr.user.id });
      expect(tx.costCentreId.name).toBe('Marketing');

      expect((await emp.agent.post(`${owner.W}/approvals/${tx.id}/approve`).send({})).body.code).toBe('SELF_APPROVAL');
      expect((await fin.agent.post(`${owner.W}/approvals/${tx.id}/approve`).send({})).status).toBe(403);
      expect((await mgr.agent.post(`${owner.W}/approvals/${tx.id}/approve`).send({})).body.item.status).toBe('pending_finance');
      expect((await fin.agent.post(`${owner.W}/approvals/${tx.id}/return`).send({ comment: '' })).status).toBe(400);
      expect((await fin.agent.post(`${owner.W}/approvals/${tx.id}/return`).send({ comment: 'Wrong date' })).body.item.returnedAtStep).toBe('finance');

      // Same amount → straight back to Finance
      const re = await emp.agent.patch(`${owner.W}/transactions/${tx.id}`).send({ note: 'Taxi (fixed)', submit: true });
      expect(re.body.transaction.status).toBe('pending_finance');
      expect((await fin.agent.post(`${owner.W}/approvals/${tx.id}/approve`).send({})).body.item.status).toBe('approved');

      const timeline = (await emp.agent.get(`${owner.W}/transactions/${tx.id}/timeline`)).body.timeline.map((t) => t.action);
      expect(timeline).toEqual(['submit', 'approve', 'return', 'submit', 'approve']);
    });

    it('changed amount after a return goes back to the line manager', async () => {
      const tx = (await submit(emp, { amount: 1500, note: 'Bus' })).body.transaction;
      await mgr.agent.post(`${owner.W}/approvals/${tx.id}/approve`).send({});
      await fin.agent.post(`${owner.W}/approvals/${tx.id}/return`).send({ comment: 'Amount looks off' });
      const re = await emp.agent.patch(`${owner.W}/transactions/${tx.id}`).send({ amount: 1400, submit: true });
      expect(re.body.transaction.status).toBe('pending_manager');
    });

    it('company-paid expenses need an account at final approval', async () => {
      const tx = (await submit(emp, { amount: 2000, note: 'Parking', paidBy: 'company' })).body.transaction;
      await mgr.agent.post(`${owner.W}/approvals/${tx.id}/approve`).send({});
      expect((await fin.agent.post(`${owner.W}/approvals/${tx.id}/approve`).send({})).body.code).toBe('ACCOUNT_REQUIRED');
      expect((await fin.agent.post(`${owner.W}/approvals/${tx.id}/approve`).send({ accountId: account.id })).body.item.accountId).toBe(account.id);
    });

    it('requires a receipt above £25 (drafts are fine)', async () => {
      const refused = await submit(emp, { amount: 2600, note: 'No receipt' });
      expect(refused.body.code).toBe('RECEIPT_REQUIRED');
      expect((await submit(emp, { amount: 2600, note: 'Draft', submit: false })).body.transaction.status).toBe('draft');
    });

    it('hides other people’s drafts and members cannot see income', async () => {
      const draft = (await submit(emp, { amount: 500, note: 'Secret draft', submit: false })).body.transaction;
      expect((await fin.agent.get(`${owner.W}/transactions`)).body.transactions.some((t) => t.id === draft.id)).toBe(false);
      await fin.agent.post(`${owner.W}/transactions`).send({ type: 'income', amount: 100000, date: today(), note: 'Client' });
      expect((await emp.agent.get(`${owner.W}/transactions?type=income`)).body.total).toBe(0);
      expect((await emp.agent.post(`${owner.W}/transactions`).send({ type: 'income', amount: 100, date: today() })).status).toBe(403);
    });
  });

  describe('reimbursements and reversals', () => {
    it('tracks reimbursements and nets reversals out', async () => {
      const r1 = (await fin.agent.get(`${owner.W}/reimbursements`)).body;
      expect(r1.totals.outstanding).toBe(3850);
      const tx = (await fin.agent.get(`${owner.W}/transactions?search=Taxi`)).body.transactions[0];

      expect((await fin.agent.delete(`${owner.W}/transactions/${tx.id}`)).body.code).toBe('LOCKED');
      expect((await emp.agent.post(`${owner.W}/transactions/${tx.id}/reverse`).send({ reason: 'x' })).status).toBe(403);
      const part = await fin.agent.post(`${owner.W}/transactions/${tx.id}/reverse`).send({ reason: 'Partial refund', amount: 850 });
      expect(part.body).toMatchObject({ reversedAmount: 850, remaining: 3000 });
      expect(part.body.transaction.amount).toBe(-850);
      expect((await fin.agent.get(`${owner.W}/reimbursements`)).body.totals.outstanding).toBe(3000);

      const mark = await fin.agent.post(`${owner.W}/reimbursements/mark`).send({ ids: [tx.id], reimbursed: true });
      expect(mark.body.updated).toBe(1);
      expect((await emp.agent.post(`${owner.W}/reimbursements/mark`).send({ ids: [tx.id], reimbursed: false })).status).toBe(403);
    });
  });

  describe('ownership and audit log', () => {
    it('records changes in the audit log (Owner/Admin/Auditor only)', async () => {
      const log = (await owner.agent.get(`${owner.W}/audit-log`)).body.entries.map((e) => e.action);
      expect(log).toEqual(expect.arrayContaining(['approval.approve', 'approval.return', 'transaction.reverse', 'income.create', 'invite.accept']));
      expect((await fin.agent.get(`${owner.W}/audit-log`)).status).toBe(403);
    });

    it('transfers ownership; the old Owner becomes Admin', async () => {
      expect((await owner.agent.delete('/api/me').send({ password: 'Sup3r-Secret!x' })).body.code).toBe('OWNER_MUST_TRANSFER');
      expect((await owner.agent.post(`${owner.W}/transfer-ownership`).send({ userId: fin.user.id })).body.workspace.pendingOwnerId).toBe(fin.user.id);
      expect((await mgr.agent.post(`${owner.W}/transfer-ownership/accept`)).status).toBe(409);
      expect((await fin.agent.post(`${owner.W}/transfer-ownership/accept`)).body.role).toBe('owner');
      const roles = Object.fromEntries((await fin.agent.get(`${owner.W}/members`)).body.members.map((m) => [m.userId, m.role]));
      expect(roles[owner.user.id]).toBe('admin');
      expect(roles[fin.user.id]).toBe('owner');
    });

    it('removing a manager moves their pending approvals up', async () => {
      const tx = (await submit(emp, { amount: 700, note: 'Snacks' })).body.transaction;
      expect(tx.status).toBe('pending_manager');
      const m = (await fin.agent.get(`${owner.W}/members`)).body.members.find((x) => x.userId === mgr.user.id);
      await fin.agent.delete(`${owner.W}/members/${m.id}`);
      const after = (await fin.agent.get(`${owner.W}/transactions/${tx.id}`)).body.transaction;
      expect(after.status).toBe('pending_finance');
      expect((await mgr.agent.get(owner.W)).status).toBe(404);
    });
  });

  describe('files', () => {
    it('only lets the right people see a receipt', async () => {
      const id = await uploadReceipt(emp);
      expect((await emp.agent.get(`/api/uploads/${id}/file`)).status).toBe(200);
      expect((await fin.agent.get(`/api/uploads/${id}`)).status).toBe(200);
      const outsider = await signUp({ first: 'Out' });
      expect((await outsider.agent.get(`/api/uploads/${id}/file`)).status).toBe(404);
      const bad = await emp.agent.post('/api/uploads/signature').send({ kind: 'receipt', workspaceId: owner.ws, contentType: 'text/html', bytes: 10 });
      expect(bad.body.code).toBe('BAD_FILE_TYPE');
    });
  });
});
