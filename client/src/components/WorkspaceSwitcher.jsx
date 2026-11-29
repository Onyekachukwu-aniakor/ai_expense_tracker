import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Check, ChevronDown, Plus } from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import { WorkspaceBadge } from './Avatar';
import { cn } from '@/lib/cn';
import { Button } from './ui/Button';
import { Drawer } from './ui/Drawer';
import { Field, Input } from './ui/Field';

const ROLE = { owner: 'Owner', admin: 'Admin', finance: 'Finance', line_manager: 'Line manager', member: 'Member', auditor: 'Auditor' };
const typeLabel = (w) => (w.type === 'company' ? 'Company' : 'Personal');

/** Pill in the top bar that lists the user's workspaces (scope §4 "Workspace switcher"). */
export function WorkspaceSwitcher() {
  const { workspace, workspaces, switchWorkspace, isDemo } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const root = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => !root.current?.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!workspace) return null;
  return (
    <div ref={root} className="relative min-w-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex max-w-full items-center gap-2 rounded-full border border-line bg-card py-2 pr-3 pl-2 text-sm font-medium whitespace-nowrap hover:bg-soft"
      >
        <WorkspaceBadge workspace={workspace} />
        <span className="truncate">{workspace.name}</span>
        <span className="hidden text-muted2 sm:inline">· {typeLabel(workspace)}</span>
        <ChevronDown className="size-3.5 shrink-0 text-muted2" strokeWidth={2.25} />
      </button>

      {open && (
        <div role="menu" className="absolute top-[calc(100%+8px)] left-0 z-30 flex w-[300px] max-w-[calc(100vw-32px)] flex-col gap-0.5 rounded-[20px] border border-line bg-card p-2 shadow-[0_20px_50px_rgba(10,11,20,.22)]">
          <div className="eyebrow px-2.5 pt-2 pb-1.5 text-[11px]">Workspaces</div>
          {workspaces.map((w) => {
            const current = w.id === workspace.id;
            return (
              <button
                key={w.id}
                type="button"
                role="menuitemradio"
                aria-checked={current}
                onClick={() => {
                  if (!current) {
                    switchWorkspace(w.id);
                    toast(`Switched to ${w.name}`);
                  }
                  setOpen(false);
                }}
                className={cn('flex items-center gap-3 rounded-2xl p-2.5 text-left hover:bg-soft', current && 'bg-soft')}
              >
                <WorkspaceBadge workspace={w} className="size-9 text-xs" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{w.name}</span>
                  <span className="mt-px block text-xs text-muted2">
                    {typeLabel(w)}
                    {w.type === 'company' && ` · ${ROLE[w.role] ?? w.role}`}
                  </span>
                </span>
                {current && <Check className="size-4 text-gain" strokeWidth={3} />}
              </button>
            );
          })}
          {!isDemo && (
            <>
              <div className="mx-1 my-1.5 h-px bg-line" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  setCreating(true);
                }}
                className="flex items-center gap-3 rounded-2xl p-2.5 text-sm font-medium hover:bg-soft"
              >
                <span className="grid size-9 place-items-center rounded-full border-[1.5px] border-dashed border-line2">
                  <Plus className="size-4" strokeWidth={2.25} />
                </span>
                Create a company workspace
              </button>
            </>
          )}
        </div>
      )}

      <CreateWorkspaceDrawer open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}

function CreateWorkspaceDrawer({ open, onClose }) {
  const { createWorkspace } = useWorkspace();
  const { register, handleSubmit, reset, formState } = useForm({ defaultValues: { name: '' } });

  const onSubmit = ({ name }) =>
    createWorkspace.mutateAsync({ name: name.trim(), type: 'company' }).then(() => {
      toast.success(`${name.trim()} created`);
      reset();
      onClose();
    }, () => {});

  return (
    <Drawer open={open} onClose={onClose} title="Create a company workspace">
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-1 flex-col gap-4">
        <p className="text-sm text-muted">
          You'll be the Owner. Inviting people, roles and approvals arrive in a later release — for now it works like a separate set of books.
        </p>
        <Field label="Company name" error={formState.errors.name?.message}>
          {(p) => <Input {...p} autoComplete="organization" {...register('name', { required: 'Enter a name', validate: (v) => v.trim().length > 0 || 'Enter a name' })} />}
        </Field>
        <div className="flex-1" />
        <Button type="submit" size="lg" loading={createWorkspace.isPending}>
          Create workspace
        </Button>
      </form>
    </Drawer>
  );
}
