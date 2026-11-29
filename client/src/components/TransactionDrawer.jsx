import { useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Trash2 } from 'lucide-react';
import {
  useAccounts,
  useCategories,
  useCostCentres,
  useCreateTransaction,
  useDeleteTransaction,
  useRestoreTransaction,
  useReverseTransaction,
  useUpdateTransaction,
  useWithdrawTransaction,
  useWorkspaceDetails,
} from '@/api/workspace';
import { ReceiptField, ReceiptPreview } from './Receipt';
import { Textarea } from './ui/Field';
import { useWorkspace } from '@/context/WorkspaceContext';
import { applyFieldErrors } from '@/lib/api';
import { formatDate, formatGBP, penceToPounds, poundsToPence, toISODate } from '@/lib/format';
import { Timeline } from './Timeline';
import { STATUS, transactionTitle } from './TransactionRow';
import { Button } from './ui/Button';
import { Drawer } from './ui/Drawer';
import { Field, Input, Select } from './ui/Field';
import { Segmented } from './ui/Segmented';
import { Tag } from './ui/Tag';

const schema = z
  .object({
    type: z.enum(['expense', 'income', 'transfer']),
    amount: z.string().refine((v) => poundsToPence(v) > 0, 'Enter an amount, like 12.50'),
    note: z.string().max(500, 'Keep it under 500 characters'),
    date: z.string().min(1, 'Pick a date'),
    categoryId: z.string(),
    accountId: z.string(),
    toAccountId: z.string(),
    costCentreId: z.string(),
    paidBy: z.enum(['company', 'personal']),
    receiptUploadId: z.string(),
  })
  .superRefine((d, ctx) => {
    if (d.type === 'expense' && !d.categoryId) ctx.addIssue({ code: 'custom', path: ['categoryId'], message: 'Choose a category' });
    if (d.type === 'transfer') {
      if (!d.accountId) ctx.addIssue({ code: 'custom', path: ['accountId'], message: 'Choose the account to move money from' });
      if (!d.toAccountId) ctx.addIssue({ code: 'custom', path: ['toAccountId'], message: 'Choose the account to move money to' });
      if (d.accountId && d.accountId === d.toAccountId) ctx.addIssue({ code: 'custom', path: ['toAccountId'], message: 'Pick a different account' });
    }
  });

export const ALERT_TEXT = {
  budget_warning: 'A budget has reached 80%.',
  budget_exceeded: 'A budget is now over its limit.',
  income_warning: "You've spent 90% of this month's income.",
  income_exceeded: 'Spending is now more than your income this month.',
};

const idOf = (ref) => (ref && typeof ref === 'object' ? ref.id : ref) ?? '';

export function TransactionDrawer({ open, onClose, tx, initialType }) {
  const { isCompany, user } = useWorkspace();
  const editing = !!tx;
  const mine = editing && idOf(tx.createdBy) === user?.id;
  // Company expenses can be edited only while Draft/Returned, by their submitter (scope §6.3).
  const readOnly = editing && isCompany && tx.type === 'expense' && !(mine && ['draft', 'returned'].includes(tx.status));
  const title = readOnly ? 'Expense details' : editing ? `Edit ${tx.type}` : 'Add transaction';

  return (
    <Drawer open={open} onClose={onClose} title={title}>
      {readOnly ? <ExpenseDetails tx={tx} mine={mine} onClose={onClose} /> : <TransactionForm tx={tx} initialType={initialType} onClose={onClose} />}
    </Drawer>
  );
}

/** Read-only view of a company expense: facts, approval timeline and the actions still allowed. */
function ExpenseDetails({ tx, mine, onClose }) {
  const { managesMoney } = useWorkspace();
  const withdraw = useWithdrawTransaction();
  const status = STATUS[tx.status];
  const pending = ['pending_manager', 'pending_finance'].includes(tx.status);
  const reversal = tx.amount < 0 || !!tx.reversalOf;
  const canReverse = managesMoney && tx.status === 'approved' && !reversal;

  const facts = [
    ['Amount', reversal ? `−${formatGBP(-tx.amount)} (reversal)` : formatGBP(tx.amount)],
    ...(tx.reversalOf ? [['Reverses', `${tx.reversalOf.note || 'Expense'} · ${formatGBP(tx.reversalOf.amount)}`]] : []),
    ['Date', formatDate(tx.date)],
    ['Category', tx.categoryId?.name ?? '—'],
    ['Paid by', tx.paidBy === 'personal' ? 'Personal — to be reimbursed' : 'Company'],
    ['Account', tx.accountId?.name ?? (tx.paidBy === 'personal' ? '—' : 'Assigned by Finance')],
    ['Cost centre', tx.costCentreId?.name ?? '—'],
    ['Submitted by', tx.createdBy ? `${tx.createdBy.firstName} ${tx.createdBy.lastName}` : '—'],
    ...(tx.paidBy === 'personal' && tx.status === 'approved' ? [['Reimbursed', tx.reimbursedAt ? formatDate(tx.reimbursedAt) : 'Not yet']] : []),
  ];

  return (
    <div className="flex flex-1 flex-col gap-5">
      <div>
        <div className="flex items-start justify-between gap-3">
          <h3 className="m-0 text-xl">{transactionTitle(tx)}</h3>
          {reversal ? <Tag tone="info">Reversal</Tag> : status ? <Tag tone={status[1]}>{status[0]}</Tag> : <Tag tone="ok">Approved</Tag>}
        </div>
        <div className="mt-1 text-[32px] font-semibold tracking-[-0.04em] tabular">{reversal ? `+${formatGBP(-tx.amount)}` : formatGBP(tx.amount)}</div>
      </div>
      <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        {facts.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-xs text-muted2">{k}</dt>
            <dd className="m-0 truncate font-medium">{v}</dd>
          </div>
        ))}
      </dl>
      {tx.receipt?.uploadId ? (
        <section>
          <h4 className="mb-2 text-sm font-semibold tracking-normal">Receipt</h4>
          <ReceiptPreview uploadId={tx.receipt.uploadId} />
        </section>
      ) : (
        !reversal && <p className="m-0 text-[13px] text-muted">No receipt attached.</p>
      )}
      {!reversal && (
        <section>
          <h4 className="mb-3 text-sm font-semibold tracking-normal">Approval timeline</h4>
          <Timeline id={tx.id} />
        </section>
      )}
      {canReverse && <ReverseForm tx={tx} onDone={onClose} />}
      <div className="flex-1" />
      <div className="flex flex-wrap gap-2">
        {mine && pending && (
          <Button
            variant="outline"
            size="lg"
            className="flex-1"
            loading={withdraw.isPending}
            onClick={() => withdraw.mutate(tx.id, { onSuccess: () => (toast.success('Withdrawn to draft. You can edit it now.'), onClose()) })}
          >
            Withdraw to draft
          </Button>
        )}
        <Button size="lg" className="flex-1" onClick={onClose}>
          Close
        </Button>
      </div>
    </div>
  );
}

/**
 * Finance correction of an approved expense (scope §6.3): a reversal entry that
 * cancels all or part of it. The original stays untouched for the audit trail.
 */
function ReverseForm({ tx, onDone }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [amount, setAmount] = useState(penceToPounds(tx.amount));
  const [error, setError] = useState('');
  const reverse = useReverseTransaction();

  if (!open) {
    return (
      <Button variant="outline" onClick={() => setOpen(true)} className="self-start">
        Reverse this expense…
      </Button>
    );
  }
  const submit = async () => {
    const pence = poundsToPence(amount);
    if (reason.trim().length < 3) return setError('Give a reason for the reversal');
    if (!(pence > 0) || pence > tx.amount) return setError(`Enter an amount up to ${formatGBP(tx.amount)}`);
    setError('');
    try {
      const r = await reverse.mutateAsync({ id: tx.id, reason: reason.trim(), amount: pence });
      toast.success(`Reversed ${formatGBP(r.reversedAmount)}${r.remaining > 0 ? ` · ${formatGBP(r.remaining)} still counted` : ''}`);
      onDone();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-line p-4">
      <h4 className="m-0 text-sm font-semibold tracking-normal">Reverse this expense</h4>
      <p className="m-0 text-xs text-muted2">Creates a correcting entry instead of editing the approved one. Use a smaller amount for a partial refund.</p>
      <Field label="Amount to reverse (£)">{(p) => <Input {...p} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />}</Field>
      <Field label="Reason" error={error}>
        {(p) => <Textarea {...p} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Duplicate claim, refunded by supplier" maxLength={300} />}
      </Field>
      <div className="flex gap-2">
        <Button variant="outline" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button variant="danger" className="flex-1" onClick={submit} loading={reverse.isPending}>
          Create reversal
        </Button>
      </div>
    </section>
  );
}

function TransactionForm({ tx, initialType, onClose }) {
  const editing = !!tx;
  const { isCompany, managesMoney, seesMoney } = useWorkspace();

  const {
    register,
    handleSubmit,
    setValue,
    setError,
    control,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      type: tx?.type ?? initialType ?? 'expense',
      amount: tx ? penceToPounds(tx.amount) : '',
      note: tx?.note ?? '',
      date: toISODate(tx?.date ?? new Date()),
      categoryId: idOf(tx?.categoryId),
      accountId: editing ? idOf(tx.accountId) : '',
      toAccountId: idOf(tx?.toAccountId),
      costCentreId: idOf(tx?.costCentreId),
      paidBy: tx?.paidBy ?? 'company',
      receiptUploadId: tx?.receipt?.uploadId ?? '',
    },
  });
  const [type, receiptUploadId, amountText] = useWatch({ control, name: ['type', 'receiptUploadId', 'amount'] });
  const details = useWorkspaceDetails();
  const receiptLimit = details.data?.workspace?.approvalSettings?.receiptRequiredAbove;
  const receiptRequired = isCompany && type === 'expense' && receiptLimit != null && poundsToPence(amountText) > receiptLimit;
  const approvalFlow = isCompany && type === 'expense';

  const categories = useCategories({ type: type === 'income' ? 'income' : 'expense' });
  const accountsQuery = useAccounts({ enabled: seesMoney });
  const costCentres = useCostCentres();
  const accounts = (accountsQuery.data?.accounts ?? []).filter((a) => !a.archived || a.id === idOf(tx?.accountId));

  // Switching between Expense and Income uses a different category list.
  useEffect(() => {
    if (!editing) setValue('categoryId', '');
  }, [type, editing, setValue]);

  const create = useCreateTransaction();
  const update = useUpdateTransaction();
  const del = useDeleteTransaction();
  const restore = useRestoreTransaction();

  // Company Members only record expenses; income and transfers are Finance/Admin/Owner (scope §6.2).
  const typeOptions = [
    { value: 'expense', label: 'Expense' },
    ...(managesMoney ? [{ value: 'income', label: 'Income' }, { value: 'transfer', label: 'Transfer' }] : []),
  ];
  const label = { expense: 'expense', income: 'income', transfer: 'transfer' }[type];

  const save = (submit) =>
    handleSubmit(async (v) => {
      // Company rule: a receipt is needed above the limit before submitting (drafts are fine).
      if (approvalFlow && submit && receiptRequired && !v.receiptUploadId) {
        setError('receiptUploadId', { message: `Attach a receipt — required for expenses over ${formatGBP(receiptLimit)}. Or save it as a draft.` });
        return;
      }
      const hadReceipt = !!tx?.receipt?.uploadId;
      const body = {
        ...(v.type === 'expense' && v.receiptUploadId ? { receipt: { uploadId: v.receiptUploadId } } : hadReceipt ? { receipt: null } : {}),
        amount: poundsToPence(v.amount),
        date: v.date,
        note: v.note.trim(),
        ...(v.type !== 'transfer' && { categoryId: v.categoryId || null }),
        ...(v.accountId && { accountId: v.accountId }),
        ...(v.type === 'transfer' && { toAccountId: v.toAccountId }),
        ...(isCompany && v.type !== 'transfer' && v.costCentreId && { costCentreId: v.costCentreId }),
      };
      try {
        let data;
        if (editing) {
          data = await update.mutateAsync({ id: tx.id, ...body, ...(approvalFlow && { submit }) });
        } else {
          data = await create.mutateAsync({ type: v.type, ...body, ...(approvalFlow && { paidBy: v.paidBy, submit }) });
        }
        const status = data.transaction?.status;
        if (data.autoApproved) toast.success('Approved automatically — there is no other approver in this workspace.');
        else if (status === 'pending_manager') toast.success('Submitted. Waiting for your line manager.');
        else if (status === 'pending_finance') toast.success('Submitted. Waiting for Finance.');
        else if (status === 'draft') toast.success('Saved as draft');
        else toast.success(editing ? 'Changes saved' : `${label[0].toUpperCase()}${label.slice(1)} added`);
        for (const alert of data.alertsTriggered ?? []) toast.warning(ALERT_TEXT[alert] ?? 'A spending alert was triggered.');
        onClose();
      } catch (err) {
        if (err.code === 'RECEIPT_REQUIRED') setError('receiptUploadId', { message: err.message });
        else applyFieldErrors(err, setError, ['amount', 'date', 'note', 'categoryId', 'accountId', 'toAccountId', 'costCentreId']);
      }
    });

  const onDelete = async () => {
    try {
      await del.mutateAsync(tx.id);
    } catch {
      return; // the error toast is shown by the query client
    }
    onClose();
    toast('Transaction deleted', {
      // mutateAsync: its promise resolves even though this form has unmounted by now.
      action: { label: 'Undo', onClick: () => restore.mutateAsync(tx.id).then(() => toast.success('Transaction restored'), () => {}) },
    });
  };

  // Company Members never pick a company account; Finance assigns it at approval.
  const showAccount = seesMoney && (type === 'transfer' || (accounts.length > 1 && !(approvalFlow && !managesMoney)));
  const activeCostCentres = (costCentres.data ?? []).filter((c) => !c.archived);

  return (
    <form onSubmit={save(true)} className="flex flex-1 flex-col gap-4" noValidate>
      {editing && tx.status === 'returned' && (
        <div className="rounded-2xl bg-bad-bg p-3.5 text-[13px] text-bad-fg">
          <strong className="font-semibold">Returned for changes.</strong> Fix what's needed, then save and resubmit.
          <div className="mt-3 text-text">
            <Timeline id={tx.id} />
          </div>
        </div>
      )}

      {!editing && typeOptions.length > 1 && (
        <Segmented label="Transaction type" size="lg" className="bg-soft" options={typeOptions} value={type} onChange={(t) => setValue('type', t)} />
      )}

      <div className="pt-4 pb-2 text-center">
        <label htmlFor="tx-amount" className="text-xs text-muted2">
          Amount
        </label>
        <div className="mt-1 flex items-baseline justify-center text-[56px] font-semibold tracking-[-0.045em]">
          <span className="text-muted2">£</span>
          <input
            id="tx-amount"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            aria-invalid={errors.amount ? true : undefined}
            aria-describedby={errors.amount ? 'tx-amount-err' : undefined}
            className="w-[6ch] min-w-0 bg-transparent text-center tabular outline-none placeholder:text-track"
            {...register('amount')}
          />
        </div>
        {errors.amount && (
          <p id="tx-amount-err" className="text-xs text-bad-fg" role="alert">
            {errors.amount.message}
          </p>
        )}
      </div>

      <Field label="Description" error={errors.note?.message}>
        {(p) => <Input {...p} placeholder={type === 'income' ? 'e.g. Salary' : type === 'transfer' ? 'e.g. To savings' : "e.g. Sainsbury's"} {...register('note')} />}
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Date" error={errors.date?.message}>
          {(p) => <Input {...p} type="date" max={toISODate()} {...register('date')} />}
        </Field>
        {type !== 'transfer' && (
          <Field label="Category" error={errors.categoryId?.message}>
            {(p) => (
              <Select {...p} {...register('categoryId')} disabled={categories.isLoading}>
                <option value="">{type === 'income' ? 'None' : 'Choose…'}</option>
                {(categories.data ?? [])
                  .filter((c) => !c.archived)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.parentId ? `  ${c.name}` : c.name}
                    </option>
                  ))}
              </Select>
            )}
          </Field>
        )}
      </div>

      {showAccount && (
        <Field label={type === 'transfer' ? 'From account' : 'Account'} error={errors.accountId?.message}>
          {(p) => (
            <Select {...p} {...register('accountId')}>
              <option value="">{type === 'transfer' ? 'Choose…' : approvalFlow ? 'Finance assigns it' : 'Last used account'}</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      {type === 'transfer' && (
        <Field label="To account" error={errors.toAccountId?.message}>
          {(p) => (
            <Select {...p} {...register('toAccountId')}>
              <option value="">Choose…</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      {approvalFlow && (
        <div className="grid grid-cols-2 gap-3">
          {!editing && (
            <Field label="Paid by">
              {(p) => (
                <Select {...p} {...register('paidBy')}>
                  <option value="company">Company</option>
                  <option value="personal">Me — reimburse me</option>
                </Select>
              )}
            </Field>
          )}
          {activeCostCentres.length > 0 && (
            <Field label="Cost centre" error={errors.costCentreId?.message}>
              {(p) => (
                <Select {...p} {...register('costCentreId')}>
                  <option value="">My default</option>
                  {activeCostCentres.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
        </div>
      )}
      {type === 'expense' && (
        <ReceiptField
          value={receiptUploadId || null}
          onChange={(id) => setValue('receiptUploadId', id ?? '', { shouldValidate: false })}
          required={receiptRequired}
          error={errors.receiptUploadId?.message}
          hint={isCompany && receiptLimit != null && !receiptRequired ? `Required for expenses over ${formatGBP(receiptLimit)}.` : undefined}
        />
      )}
      {approvalFlow && !editing && (
        <p className="text-xs text-muted2">Expenses go to your line manager, then Finance. Approved ones count towards budgets.</p>
      )}

      <div className="flex-1" />
      <div className="flex gap-2">
        {editing ? (
          <Button variant="danger" size="lg" onClick={onDelete} loading={del.isPending} aria-label="Delete transaction">
            <Trash2 className="size-4" />
          </Button>
        ) : (
          !approvalFlow && (
            <Button variant="outline" size="lg" className="flex-1" onClick={onClose}>
              Cancel
            </Button>
          )
        )}
        {approvalFlow && (
          <Button variant="outline" size="lg" className="flex-1" onClick={save(false)} disabled={isSubmitting}>
            {editing ? 'Save' : 'Save draft'}
          </Button>
        )}
        <Button type="submit" size="lg" className="flex-[1.4]" loading={isSubmitting}>
          {approvalFlow ? (editing ? 'Save & resubmit' : 'Submit for approval') : editing ? 'Save changes' : `Add ${label}`}
        </Button>
      </div>
    </form>
  );
}
