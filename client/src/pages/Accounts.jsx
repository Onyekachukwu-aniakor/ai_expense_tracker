import { useState } from 'react';
import { Navigate } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Pencil, Plus } from 'lucide-react';
import { useAccounts, useCreateAccount, useUpdateAccount } from '@/api/workspace';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/Button';
import { ErrorState, Skeleton } from '@/components/ui/Card';
import { Drawer } from '@/components/ui/Drawer';
import { Field, Input, Select } from '@/components/ui/Field';
import { useWorkspace } from '@/context/WorkspaceContext';
import { applyFieldErrors } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatGBP, penceToPounds, splitGBP } from '@/lib/format';

const TYPES = { bank: 'Current account', savings: 'Savings account', card: 'Card', cash: 'Cash', other: 'Other' };
// Card styles from the design: dark, white, lime, then repeat.
const STYLES = ['bg-panel text-white', 'bg-card text-text', 'bg-lime text-[#0e0f0c]'];

export default function Accounts() {
  const { workspace, seesMoney, managesMoney } = useWorkspace();
  const { data, isPending, error, refetch } = useAccounts({ enabled: seesMoney });
  const [editing, setEditing] = useState(null);

  if (!seesMoney) return <Navigate to="/403" replace />;
  const total = splitGBP(data?.totalBalance ?? 0);

  return (
    <>
      <PageHeader eyebrow={workspace?.name} title="Accounts">
        {managesMoney && (
          <Button onClick={() => setEditing({})}>
            <Plus className="size-4 text-lime" strokeWidth={2.5} />
            Add account
          </Button>
        )}
      </PageHeader>

      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : isPending ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-48 rounded-3xl" />
          ))}
        </div>
      ) : (
        <>
          <div>
            <div className="text-sm text-muted">Total across {data.accounts.length} {data.accounts.length === 1 ? 'account' : 'accounts'}</div>
            <div className="mt-1 text-4xl font-semibold tracking-[-0.04em] tabular">
              {total.whole}
              <span className="text-muted2">{total.pence}</span>
            </div>
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
            {data.accounts.map((a, i) => (
              <article key={a.id} className={cn('relative flex min-h-48 flex-col justify-between gap-6 overflow-hidden rounded-3xl p-6', STYLES[i % 3])}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="m-0 truncate text-[15px] font-semibold tracking-normal">{a.name}</h2>
                    <div className="mt-0.5 text-xs opacity-70">{TYPES[a.type] ?? a.type}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    {a.isDefault && <span className="rounded-full bg-lime px-2.5 py-[3px] text-[11px] font-semibold text-[#0e0f0c] ring-1 ring-[#0e0f0c]/10">Default</span>}
                    {managesMoney && (
                      <button type="button" onClick={() => setEditing(a)} aria-label={`Edit ${a.name}`} className="grid size-9 place-items-center rounded-full bg-current/10 hover:bg-current/20">
                        <Pencil className="size-4" />
                      </button>
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-[32px] leading-none font-semibold tracking-[-0.04em] tabular">{formatGBP(a.balance)}</div>
                  <div className="mt-2 text-xs opacity-70">Opening balance {formatGBP(a.openingBalance)}</div>
                </div>
              </article>
            ))}
          </div>
          <p className="text-[13px] text-muted">
            Balances are worked out from the opening balance plus every approved transaction. To match your bank, edit the opening balance.
          </p>
        </>
      )}

      <Drawer open={editing !== null} onClose={() => setEditing(null)} title={editing?.id ? `Edit ${editing.name}` : 'Add account'}>
        {editing !== null && <AccountForm key={editing.id ?? 'new'} account={editing} onClose={() => setEditing(null)} />}
      </Drawer>
    </>
  );
}

const schema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(60),
  type: z.enum(['bank', 'savings', 'card', 'cash', 'other']),
  openingBalance: z.string().refine((v) => /^-?\d+(\.\d{1,2})?$/.test(v.replace(/[£,\s]/g, '')), 'Enter an amount, like 1250.00 (negative for a card you owe on)'),
});

function AccountForm({ account, onClose }) {
  const isEdit = !!account.id;
  const create = useCreateAccount();
  const update = useUpdateAccount();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { name: account.name ?? '', type: account.type ?? 'bank', openingBalance: isEdit ? penceToPounds(account.openingBalance) : '0.00' },
  });

  const onSubmit = async (v) => {
    const body = { name: v.name, type: v.type, openingBalance: Math.round(parseFloat(v.openingBalance.replace(/[£,\s]/g, '')) * 100) };
    try {
      if (isEdit) await update.mutateAsync({ id: account.id, ...body });
      else await create.mutateAsync(body);
      toast.success(isEdit ? 'Account updated' : `${v.name} added`);
      onClose();
    } catch (err) {
      applyFieldErrors(err, setError, ['name', 'type', 'openingBalance']);
    }
  };

  const archive = async () => {
    try {
      await update.mutateAsync({ id: account.id, archived: true });
      toast.success(`${account.name} archived`);
      onClose();
    } catch {
      /* toast shown by the query client */
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-1 flex-col gap-4" noValidate>
      <Field label="Name" error={errors.name?.message}>
        {(p) => <Input {...p} placeholder="e.g. Savings" {...register('name')} />}
      </Field>
      <Field label="Type" error={errors.type?.message}>
        {(p) => (
          <Select {...p} {...register('type')}>
            {Object.entries(TYPES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Opening balance (£)" error={errors.openingBalance?.message} hint="What was in the account before you started tracking it.">
        {(p) => <Input {...p} inputMode="decimal" {...register('openingBalance')} />}
      </Field>
      <div className="flex-1" />
      <div className="flex gap-2">
        {isEdit && !account.isDefault ? (
          <Button variant="danger" size="lg" onClick={archive} loading={update.isPending && !isSubmitting}>
            Archive
          </Button>
        ) : (
          <Button variant="outline" size="lg" className="flex-1" onClick={onClose}>
            Cancel
          </Button>
        )}
        <Button type="submit" size="lg" className="flex-[1.4]" loading={isSubmitting}>
          {isEdit ? 'Save changes' : 'Add account'}
        </Button>
      </div>
    </form>
  );
}
