import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Download, Plus, Search, SlidersHorizontal, Upload, X } from 'lucide-react';
import { useCategories, useExportUrl, useTransactions } from '@/api/workspace';
import { PageHeader } from '@/components/PageHeader';
import { TransactionRow } from '@/components/TransactionRow';
import { Button } from '@/components/ui/Button';
import { Card, EmptyState, ErrorState, Skeleton } from '@/components/ui/Card';
import { Select } from '@/components/ui/Field';
import { Segmented } from '@/components/ui/Segmented';
import { useTransactionDrawer } from '@/context/TransactionDrawerContext';
import { useWorkspace } from '@/context/WorkspaceContext';
import { cn } from '@/lib/cn';
import { FilterChips, FiltersPanel, useFilterLookups } from '@/components/TransactionFilters';
import { apiFiltersFromParams, panelFilterCount } from '@/lib/transactionFilters';
import { formatDayHeading, formatGBP, toISODate } from '@/lib/format';

const TYPES = [
  { value: '', label: 'All' },
  { value: 'expense', label: 'Expenses' },
  { value: 'income', label: 'Income' },
  { value: 'transfer', label: 'Transfers' },
];

// Company workspaces filter by approval status (scope §6.7).
const STATUSES = [
  { value: '', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'returned', label: 'Returned' },
  { value: 'draft', label: 'Drafts' },
];

const SORTS = [
  { value: '-date', label: 'Newest first' },
  { value: 'date', label: 'Oldest first' },
  { value: '-amount', label: 'Largest first' },
  { value: 'amount', label: 'Smallest first' },
];

function useDebounced(value, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function Transactions() {
  const { workspace, canWrite, managesMoney, isCompany } = useWorkspace();
  const { openNew, openEdit } = useTransactionDrawer();
  const [params, setParams] = useSearchParams();

  // Filters live in the URL, so they survive a refresh and can be shared.
  const type = params.get('type') ?? '';
  const status = params.get('status') ?? '';
  const categoryId = params.get('categoryId') ?? '';
  const sort = params.get('sort') ?? '-date';
  const [panelOpen, setPanelOpen] = useState(false);
  const lookups = useFilterLookups();
  const panelCount = panelFilterCount(params);

  /** Sets several URL params at once ('' removes one). */
  const setMany = (values) =>
    setParams(
      (p) => {
        for (const [k, v] of Object.entries(values)) {
          if (v) p.set(k, v);
          else p.delete(k);
        }
        return p;
      },
      { replace: true },
    );
  const [search, setSearch] = useState(params.get('search') ?? '');
  const debounced = useDebounced(search.trim());

  const setParam = (key, value) =>
    setParams(
      (p) => {
        if (value) p.set(key, value);
        else p.delete(key);
        return p;
      },
      { replace: true },
    );

  // App shortcut / links like /transactions?new=expense open the add drawer.
  const newType = params.get('new');
  useEffect(() => {
    if (!newType) return;
    openNew(['expense', 'income', 'transfer'].includes(newType) ? newType : 'expense');
    setParam('new', '');
  }, [newType]); // eslint-disable-line react-hooks/exhaustive-deps

  const urlSearch = params.get('search') ?? '';
  useEffect(() => {
    if (debounced !== urlSearch) setParam('search', debounced);
  }, [debounced]); // eslint-disable-line react-hooks/exhaustive-deps
  // Only when the URL changes from outside (the top-bar search box), copy it into the input.
  useEffect(() => {
    if (urlSearch !== debounced) setSearch(urlSearch);
  }, [urlSearch]); // eslint-disable-line react-hooks/exhaustive-deps

  const paramString = params.toString();
  const filters = useMemo(() => {
    const f = apiFiltersFromParams(new URLSearchParams(paramString));
    delete f.search;
    return { ...f, ...(debounced && { search: debounced }) };
  }, [paramString, debounced]);
  const { data, isPending, error, refetch, fetchNextPage, hasNextPage, isFetchingNextPage, isFetching } = useTransactions(filters);
  const categories = useCategories();

  const items = data?.pages.flatMap((p) => p.transactions) ?? [];
  const total = data?.pages[0]?.total ?? 0;
  const byDate = sort.endsWith('date');

  // Group by day when sorted by date (as in the design).
  const groups = useMemo(() => {
    if (!byDate) return [{ key: 'all', rows: items }];
    const map = new Map();
    for (const tx of items) {
      const key = toISODate(tx.date);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(tx);
    }
    return [...map].map(([key, rows]) => ({
      key,
      label: formatDayHeading(rows[0].date),
      net: rows.reduce((s, t) => s + (t.type === 'income' ? t.amount : t.type === 'expense' ? -t.amount : 0), 0),
      rows,
    }));
  }, [items, byDate]);

  const hasFilters = !!(type || status || categoryId || debounced || panelCount);
  const exportUrl = useExportUrl();

  return (
    <>
      <PageHeader eyebrow={workspace?.name} title="Transactions">
        <Button variant="outline" href={exportUrl(filters)} download className="max-md:hidden">
          <Download className="size-4" />
          Export CSV
        </Button>
        {managesMoney && (
          <Button variant="outline" to="/import" className="max-md:hidden">
            <Upload className="size-4" />
            Import
          </Button>
        )}
        {canWrite && (
          <Button onClick={() => openNew()} className="max-md:hidden">
            <Plus className="size-4 text-lime" strokeWidth={2.5} />
            {isCompany && !managesMoney ? 'New expense' : 'Add transaction'}
          </Button>
        )}
      </PageHeader>

      <div className="flex flex-wrap items-center gap-2">
        {isCompany ? (
          <Segmented label="Status" options={STATUSES} value={status} onChange={(v) => setParam('status', v)} className="max-w-full overflow-x-auto" />
        ) : (
          <Segmented label="Type" options={TYPES} value={type} onChange={(v) => setParam('type', v)} className="max-w-full overflow-x-auto" />
        )}
        <div className="flex h-11 min-w-[200px] flex-1 items-center gap-2 rounded-full border border-line bg-card px-3.5 text-sm focus-within:border-ink">
          <Search className="size-4 shrink-0 text-muted2" />
          <label htmlFor="tx-search" className="sr-only">
            Search notes
          </label>
          <input
            id="tx-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search notes"
            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted2"
          />
          {search && (
            <button type="button" onClick={() => setSearch('')} aria-label="Clear search" className="text-muted2 hover:text-text">
              <X className="size-4" />
            </button>
          )}
        </div>
        <div className="w-44">
          <Select aria-label="Category" value={categoryId} onChange={(e) => setParam('categoryId', e.target.value)} className="rounded-full">
            <option value="">All categories</option>
            {(categories.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.type})
              </option>
            ))}
          </Select>
        </div>
        <Button variant={panelCount ? 'primary' : 'outline'} onClick={() => setPanelOpen((o) => !o)} aria-expanded={panelOpen}>
          <SlidersHorizontal className="size-4" />
          Filters{panelCount > 0 && ` · ${panelCount}`}
        </Button>
        <div className="w-40">
          <Select aria-label="Sort" value={sort} onChange={(e) => setParam('sort', e.target.value === '-date' ? '' : e.target.value)} className="rounded-full">
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {panelOpen && (
        <FiltersPanel
          key={paramString}
          params={params}
          lookups={lookups}
          onClose={() => setPanelOpen(false)}
          onApply={(values) => {
            setMany(values);
            setPanelOpen(false);
          }}
        />
      )}
      <FilterChips params={params} lookups={lookups} onRemove={(keys) => setMany(Object.fromEntries(keys.map((k) => [k, ''])))} />

      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : isPending ? (
        <Card className="flex flex-col gap-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </Card>
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            title={hasFilters ? 'Nothing matches these filters' : 'No transactions yet'}
            action={
              hasFilters ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSearch('');
                    setParams({}, { replace: true });
                  }}
                >
                  Clear filters
                </Button>
              ) : (
                canWrite && (
                  <Button size="sm" onClick={() => openNew()}>
                    Add your first transaction
                  </Button>
                )
              )
            }
          >
            {hasFilters ? 'Try a wider date range, another amount or fewer filters.' : 'Income, expenses and transfers you add will appear here.'}
          </EmptyState>
        </Card>
      ) : (
        <div className={cn('flex flex-col gap-4 transition-opacity', isFetching && !isFetchingNextPage && 'opacity-70')}>
          <p className="text-[13px] text-muted" aria-live="polite">
            {total} {total === 1 ? 'transaction' : 'transactions'}
            {hasFilters && ' match'}
            {isCompany ? ' · Select one for details and its approval history' : canWrite && ' · Select one to edit or delete it'}
          </p>
          {groups.map((g) => (
            <Card key={g.key} className="px-5 pt-4 pb-2">
              {g.label && (
                <div className="flex justify-between pb-2 text-[13px]">
                  <h2 className="m-0 text-[13px] font-semibold tracking-normal">{g.label}</h2>
                  <span className={cn('font-mono text-muted', g.net > 0 && 'text-gain')}>
                    {g.net > 0 ? '+' : g.net < 0 ? '−' : ''}
                    {formatGBP(Math.abs(g.net))}
                  </span>
                </div>
              )}
              {g.rows.map((tx) => (
                <TransactionRow key={tx.id} tx={tx} showDate={!byDate} showPerson={isCompany} onClick={isCompany || canWrite ? () => openEdit(tx) : undefined} />
              ))}
            </Card>
          ))}
          {hasNextPage && (
            <Button variant="outline" className="self-center" onClick={() => fetchNextPage()} loading={isFetchingNextPage}>
              Load more
            </Button>
          )}
        </div>
      )}
    </>
  );
}
