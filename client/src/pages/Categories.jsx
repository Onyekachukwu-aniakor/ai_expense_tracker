import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Plus } from 'lucide-react';
import { useBudgets, useCategories, useCreateCategory, useUpdateCategory } from '@/api/workspace';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle, ErrorState, Skeleton } from '@/components/ui/Card';
import { Drawer } from '@/components/ui/Drawer';
import { Field, Input, Select } from '@/components/ui/Field';
import { Tag } from '@/components/ui/Tag';
import { useWorkspace } from '@/context/WorkspaceContext';
import { applyFieldErrors } from '@/lib/api';
import { cn } from '@/lib/cn';

const COLORS = ['#0e0f0c', '#d4f25a', '#9aa0ff', '#ff7a59', '#ffb547', '#5fb894', '#3b82f6', '#ec4899'];

export default function Categories() {
  const { workspace, managesSettings, seesMoney } = useWorkspace();
  const { data, isPending, error, refetch } = useCategories();
  const budgets = useBudgets();
  const [editing, setEditing] = useState(null);

  const budgeted = new Set((budgets.data ?? []).map((b) => b.categoryId).filter(Boolean));
  const groups = [
    { type: 'expense', title: 'Expense categories' },
    ...(seesMoney ? [{ type: 'income', title: 'Income categories' }] : []),
  ].map((g) => {
    const all = (data ?? []).filter((c) => c.type === g.type && !c.archived);
    const parents = all.filter((c) => !c.parentId);
    return { ...g, count: all.length, rows: parents.map((p) => ({ ...p, children: all.filter((c) => c.parentId === p.id) })) };
  });

  return (
    <>
      <PageHeader eyebrow={workspace?.name} title="Categories">
        {managesSettings && (
          <Button onClick={() => setEditing({})}>
            <Plus className="size-4 text-lime" strokeWidth={2.5} />
            New category
          </Button>
        )}
      </PageHeader>

      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : isPending ? (
        <Skeleton className="h-80 rounded-3xl" />
      ) : (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(320px,1fr))] items-start gap-4">
          {groups.map((g) => (
            <Card key={g.type}>
              <CardTitle action={<span className="text-xs text-muted2">{g.count} categories</span>}>{g.title}</CardTitle>
              <ul className="mt-3 list-none p-0">
                {g.rows.map((c) => (
                  <li key={c.id} className="border-t border-line">
                    <CategoryLine category={c} hasBudget={budgeted.has(c.id)} onEdit={managesSettings ? () => setEditing(c) : undefined} />
                    {c.children.map((child) => (
                      <CategoryLine key={child.id} category={child} child hasBudget={budgeted.has(child.id)} onEdit={managesSettings ? () => setEditing(child) : undefined} />
                    ))}
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}

      <Drawer open={editing !== null} onClose={() => setEditing(null)} title={editing?.id ? `Edit ${editing.name}` : 'New category'}>
        {editing !== null && <CategoryForm key={editing.id ?? 'new'} category={editing} categories={data ?? []} onClose={() => setEditing(null)} />}
      </Drawer>
    </>
  );
}

function CategoryLine({ category: c, child, hasBudget, onEdit }) {
  const Comp = onEdit ? 'button' : 'div';
  return (
    <Comp
      type={onEdit ? 'button' : undefined}
      onClick={onEdit}
      className={cn('flex w-full items-center gap-3 py-3 text-left', child && 'pl-7', onEdit && 'rounded-xl hover:bg-soft/60')}
    >
      <span className="size-3 shrink-0 rounded-full" style={{ background: c.color ?? 'var(--line2)' }} aria-hidden="true" />
      <span className={cn('flex-1 truncate', child ? 'text-[13px] text-text2' : 'text-sm font-medium')}>{c.name}</span>
      {hasBudget && <Tag tone="info">Budget</Tag>}
    </Comp>
  );
}

const schema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(60),
  type: z.enum(['expense', 'income']),
  parentId: z.string(),
  color: z.string(),
});

function CategoryForm({ category, categories, onClose }) {
  const isEdit = !!category.id;
  const create = useCreateCategory();
  const update = useUpdateCategory();
  const {
    register,
    handleSubmit,
    setError,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { name: category.name ?? '', type: category.type ?? 'expense', parentId: category.parentId ?? '', color: category.color ?? COLORS[2] },
  });
  const type = watch('type');
  const color = watch('color');
  const parents = categories.filter((c) => c.type === type && !c.parentId && !c.archived && c.id !== category.id);

  const onSubmit = async (v) => {
    try {
      if (isEdit) await update.mutateAsync({ id: category.id, name: v.name, color: v.color });
      else await create.mutateAsync({ name: v.name, type: v.type, color: v.color, ...(v.parentId && { parentId: v.parentId }) });
      toast.success(isEdit ? 'Category updated' : `${v.name} added`);
      onClose();
    } catch (err) {
      applyFieldErrors(err, setError, ['name', 'type', 'parentId', 'color']);
    }
  };

  const archive = async () => {
    try {
      await update.mutateAsync({ id: category.id, archived: true });
      toast.success(`${category.name} archived. Past transactions keep it.`);
      onClose();
    } catch {
      /* toast shown by the query client */
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-1 flex-col gap-4" noValidate>
      <Field label="Name" error={errors.name?.message}>
        {(p) => <Input {...p} placeholder="e.g. Pets" {...register('name')} />}
      </Field>
      {!isEdit && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type">
            {(p) => (
              <Select {...p} {...register('type', { onChange: () => setValue('parentId', '') })}>
                <option value="expense">Expense</option>
                <option value="income">Income</option>
              </Select>
            )}
          </Field>
          <Field label="Inside" error={errors.parentId?.message}>
            {(p) => (
              <Select {...p} {...register('parentId')}>
                <option value="">— Top level —</option>
                {parents.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
      )}
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-medium text-text2">Colour</legend>
        <div className="flex flex-wrap gap-2">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setValue('color', c)}
              aria-label={`Colour ${c}`}
              aria-pressed={color === c}
              className={cn('size-9 rounded-full', color === c && 'ring-2 ring-text ring-offset-2 ring-offset-card')}
              style={{ background: c }}
            />
          ))}
        </div>
      </fieldset>
      <div className="flex-1" />
      <div className="flex gap-2">
        {isEdit ? (
          <Button variant="danger" size="lg" onClick={archive} loading={update.isPending && !isSubmitting}>
            Archive
          </Button>
        ) : (
          <Button variant="outline" size="lg" className="flex-1" onClick={onClose}>
            Cancel
          </Button>
        )}
        <Button type="submit" size="lg" className="flex-[1.4]" loading={isSubmitting}>
          {isEdit ? 'Save changes' : 'Add category'}
        </Button>
      </div>
    </form>
  );
}
