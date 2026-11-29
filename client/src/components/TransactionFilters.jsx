import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useAccounts, useCostCentres, useMembers, useTags } from '@/api/workspace';
import { useWorkspace } from '@/context/WorkspaceContext';
import { activeChips, datePresets, filterProblems } from '@/lib/transactionFilters';
import { Button } from './ui/Button';
import { Card } from './ui/Card';
import { Field, Input, Select } from './ui/Field';

/** Lookups (accounts, cost centres, people) for the panel and the chips, fetched only when the role can see them. */
export function useFilterLookups() {
  const { seesMoney, isCompany } = useWorkspace();
  const accounts = useAccounts({ enabled: seesMoney });
  const costCentres = useCostCentres();
  const members = useMembers({ enabled: isCompany && seesMoney });
  return {
    accounts: (accounts.data?.accounts ?? []).filter((a) => !a.archived),
    costCentres: (costCentres.data ?? []).filter((c) => !c.archived),
    members: members.data?.members ?? [],
  };
}

/**
 * "More filters" panel (scope §6.7): date range, account, tag, amount range and,
 * for companies, cost centre, submitter and "only mine". Edits a draft and applies
 * it to the URL in one go.
 */
export function FiltersPanel({ params, onApply, onClose, lookups }) {
  const { seesMoney, isCompany } = useWorkspace();
  const tags = useTags();
  const read = (k) => params.get(k) ?? '';
  const [draft, setDraft] = useState(() => Object.fromEntries(['from', 'to', 'accountId', 'tag', 'min', 'max', 'costCentreId', 'submittedBy', 'mine'].map((k) => [k, read(k)])));
  const set = (k) => (e) => setDraft((d) => ({ ...d, [k]: e?.target ? (e.target.type === 'checkbox' ? (e.target.checked ? 'true' : '') : e.target.value) : e }));
  const problems = filterProblems(new URLSearchParams(Object.entries(draft).filter(([, v]) => v)));

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <Card as="form" className="flex flex-col gap-4" aria-label="More filters" onSubmit={(e) => (e.preventDefault(), !problems.length && onApply(draft))}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] font-medium text-text2">Dates:</span>
        {datePresets().map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setDraft((d) => ({ ...d, from: p.from, to: p.to }))}
            className={`rounded-full px-3 py-1.5 text-[13px] ${draft.from === p.from && draft.to === p.to ? 'bg-ink text-inkfg' : 'bg-soft hover:bg-seg'}`}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="From">{(p) => <Input {...p} type="date" value={draft.from} onChange={set('from')} />}</Field>
        <Field label="To">{(p) => <Input {...p} type="date" value={draft.to} onChange={set('to')} />}</Field>
        <Field label="Min amount (£)">{(p) => <Input {...p} inputMode="decimal" placeholder="0.00" value={draft.min} onChange={set('min')} />}</Field>
        <Field label="Max amount (£)">{(p) => <Input {...p} inputMode="decimal" placeholder="Any" value={draft.max} onChange={set('max')} />}</Field>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {seesMoney && lookups.accounts.length > 0 && (
          <Field label="Account">
            {(p) => (
              <Select {...p} value={draft.accountId} onChange={set('accountId')}>
                <option value="">Any account</option>
                {lookups.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        <Field label="Tag">
          {(p) => (
            <>
              <Input {...p} list="tag-options" placeholder="e.g. groceries" value={draft.tag} onChange={set('tag')} />
              <datalist id="tag-options">
                {(tags.data ?? []).map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </>
          )}
        </Field>
        {isCompany && lookups.costCentres.length > 0 && (
          <Field label="Cost centre">
            {(p) => (
              <Select {...p} value={draft.costCentreId} onChange={set('costCentreId')}>
                <option value="">Any cost centre</option>
                {lookups.costCentres.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        {isCompany && seesMoney && lookups.members.length > 0 && (
          <Field label="Submitted by">
            {(p) => (
              <Select {...p} value={draft.submittedBy} onChange={set('submittedBy')} disabled={draft.mine === 'true'}>
                <option value="">Anyone</option>
                {lookups.members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.firstName} {m.lastName}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
      </div>
      {isCompany && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-[#0e0f0c]" checked={draft.mine === 'true'} onChange={set('mine')} />
          Only expenses I submitted
        </label>
      )}
      {problems.length > 0 && (
        <p className="m-0 text-xs text-bad-fg" role="alert">
          {problems.join(' ')}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={problems.length > 0}>
          Apply filters
        </Button>
        <Button variant="outline" onClick={() => onApply(Object.fromEntries(Object.keys(draft).map((k) => [k, ''])))}>
          Clear these
        </Button>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </Card>
  );
}

/** Removable chips for the active panel filters. */
export function FilterChips({ params, lookups, onRemove }) {
  const chips = activeChips(params, lookups);
  if (!chips.length) return null;
  return (
    <ul className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label="Active filters">
      {chips.map((c) => (
        <li key={c.keys.join()}>
          <button
            type="button"
            onClick={() => onRemove(c.keys)}
            className="flex items-center gap-1.5 rounded-full bg-ink py-1.5 pr-2.5 pl-3.5 text-[13px] text-inkfg hover:opacity-90"
            aria-label={`Remove filter: ${c.label}`}
          >
            {c.label}
            <X className="size-3.5" />
          </button>
        </li>
      ))}
    </ul>
  );
}
