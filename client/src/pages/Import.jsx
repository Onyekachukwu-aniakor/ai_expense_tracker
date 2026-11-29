import { useMemo, useRef, useState } from 'react';
import { Navigate } from 'react-router';
import { FileUp } from 'lucide-react';
import { toast } from 'sonner';
import { useAccounts, useImportCommit, useImportPreview } from '@/api/workspace';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle, EmptyState } from '@/components/ui/Card';
import { Field, Select } from '@/components/ui/Field';
import { Tag } from '@/components/ui/Tag';
import { useWorkspace } from '@/context/WorkspaceContext';
import { cn } from '@/lib/cn';
import { guessColumns, parseCsv } from '@/lib/csv';
import { formatDate, formatGBP } from '@/lib/format';

const MAX_ROWS = 2000;
const STEPS = ['Upload', 'Match columns', 'Preview', 'Done'];

/** Import a bank statement (scope §8): upload → map columns → preview → import. */
export default function Import() {
  const { workspace, managesMoney } = useWorkspace();
  const [step, setStep] = useState(0);
  const [file, setFile] = useState(null); // { name, header, rows }
  const [map, setMap] = useState(null);
  const [options, setOptions] = useState({ accountId: '', mode: 'signed', negativeIsSpending: true, hasHeader: true, skipDuplicates: true });
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const previewMut = useImportPreview();
  const commit = useImportCommit();
  const accounts = useAccounts();

  if (!managesMoney) return <Navigate to="/403" replace />;

  const body = () => ({
    rows: toRows(file, map, options),
    ...(options.accountId && { accountId: options.accountId }),
    skipDuplicates: options.skipDuplicates,
  });

  const runPreview = () =>
    previewMut.mutate(body(), {
      onSuccess: (data) => {
        setPreview(data);
        setStep(2);
      },
      onError: (err) => toast.error(err.message),
    });

  const runImport = () =>
    commit.mutate(body(), {
      onSuccess: (data) => {
        setResult(data);
        setStep(3);
        toast.success(`${data.imported} transactions imported`);
      },
    });

  return (
    <>
      <PageHeader eyebrow={workspace?.name} title="Import transactions" />
      <ol className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s} className={cn('rounded-full px-3.5 py-1.5 text-[13px] font-medium', i === step ? 'bg-ink text-inkfg' : i < step ? 'bg-ok-bg text-ok-fg' : 'bg-card text-muted')} aria-current={i === step ? 'step' : undefined}>
            {i + 1}. {s}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <UploadStep
          onLoaded={(f) => {
            setFile(f);
            const g = guessColumns(f.header);
            const mode = g.amount === -1 && (g.moneyIn !== -1 || g.moneyOut !== -1) ? 'split' : 'signed';
            setMap(g);
            setOptions((o) => ({ ...o, mode }));
            setStep(1);
          }}
        />
      )}

      {step === 1 && file && (
        <MapStep
          file={file}
          map={map}
          setMap={setMap}
          options={options}
          setOptions={setOptions}
          accounts={accounts.data?.accounts ?? []}
          onBack={() => setStep(0)}
          onNext={runPreview}
          loading={previewMut.isPending}
        />
      )}

      {step === 2 && preview && (
        <PreviewStep
          preview={preview}
          options={options}
          setOptions={setOptions}
          onBack={() => setStep(1)}
          onImport={runImport}
          loading={commit.isPending}
        />
      )}

      {step === 3 && result && (
        <Card>
          <EmptyState
            title={`${result.imported} transactions imported`}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button to="/transactions">View transactions</Button>
                <Button variant="outline" onClick={() => (setStep(0), setFile(null), setPreview(null), setResult(null))}>
                  Import another file
                </Button>
              </div>
            }
          >
            {result.skippedDuplicates > 0 && `${result.skippedDuplicates} duplicates skipped. `}
            {result.invalid > 0 && `${result.invalid} rows had errors and weren't imported. `}
            Imported rows are tagged “imported”.
          </EmptyState>
        </Card>
      )}
    </>
  );
}

/** Turns the parsed file into { date, description, amount, category } rows for the API. */
function toRows(file, map, options) {
  const data = options.hasHeader ? file.rows : [file.header, ...file.rows];
  return data.slice(0, MAX_ROWS).map((r) => {
    let amount;
    if (options.mode === 'split') {
      const out = map.moneyOut >= 0 ? r[map.moneyOut] : '';
      const inn = map.moneyIn >= 0 ? r[map.moneyIn] : '';
      amount = out && out.replace(/[£,\s0.]/g, '') ? `-${out.replace(/^-/, '')}` : inn || '0';
    } else {
      amount = map.amount >= 0 ? r[map.amount] : '';
      if (!options.negativeIsSpending && amount) amount = amount.startsWith('-') ? amount.slice(1) : `-${amount}`;
    }
    return {
      date: map.date >= 0 ? r[map.date] : '',
      description: map.description >= 0 ? r[map.description] : '',
      amount,
      ...(map.category >= 0 && r[map.category] && { category: r[map.category] }),
    };
  });
}

function UploadStep({ onLoaded }) {
  const input = useRef(null);
  const [drag, setDrag] = useState(false);

  const read = async (f) => {
    if (!f) return;
    if (f.size > 3 * 1024 * 1024) return toast.error('That file is over 3 MB. Split it into smaller statements.');
    const rows = parseCsv(await f.text());
    if (rows.length < 2) return toast.error("That file doesn't look like a CSV with transactions.");
    if (rows.length - 1 > MAX_ROWS) toast.warning(`Only the first ${MAX_ROWS.toLocaleString()} rows will be imported.`);
    onLoaded({ name: f.name, header: rows[0], rows: rows.slice(1) });
  };

  return (
    <Card>
      <div
        onDragOver={(e) => (e.preventDefault(), setDrag(true))}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => (e.preventDefault(), setDrag(false), read(e.dataTransfer.files[0]))}
        className={cn('grid place-items-center rounded-2xl border-[1.5px] border-dashed p-10 text-center', drag ? 'border-ink bg-soft' : 'border-line2')}
      >
        <div className="flex max-w-md flex-col items-center gap-3">
          <span className="grid size-14 place-items-center rounded-[18px] bg-lime text-[#0e0f0c]">
            <FileUp className="size-6" />
          </span>
          <p className="m-0 text-base font-medium">Drop a CSV bank statement here</p>
          <p className="m-0 text-sm text-muted">Most UK banks let you download one (Monzo, Starling, Barclays, HSBC, Nationwide…). You'll match the columns next and see a preview before anything is saved.</p>
          <Button onClick={() => input.current?.click()}>Choose a file</Button>
          <input ref={input} type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => read(e.target.files[0])} aria-label="CSV file" />
        </div>
      </div>
    </Card>
  );
}

function ColumnSelect({ label, header, value, onChange, optional }) {
  return (
    <Field label={label}>
      {(p) => (
        <Select {...p} value={value} onChange={(e) => onChange(Number(e.target.value))}>
          <option value={-1}>{optional ? '— None —' : 'Choose a column…'}</option>
          {header.map((h, i) => (
            <option key={i} value={i}>
              {h || `Column ${i + 1}`}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}

function MapStep({ file, map, setMap, options, setOptions, accounts, onBack, onNext, loading }) {
  const set = (k) => (v) => setMap((m) => ({ ...m, [k]: v }));
  const header = options.hasHeader ? file.header : file.header.map((_, i) => `Column ${i + 1}`);
  const sample = (options.hasHeader ? file.rows : [file.header, ...file.rows]).slice(0, 4);
  const ready = map.date >= 0 && (options.mode === 'signed' ? map.amount >= 0 : map.moneyIn >= 0 || map.moneyOut >= 0);

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
      <Card className="flex flex-col gap-4">
        <CardTitle>Match the columns</CardTitle>
        <p className="m-0 text-[13px] text-muted">
          {file.name} · {file.rows.length.toLocaleString()} rows
        </p>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-[#0e0f0c]" checked={options.hasHeader} onChange={(e) => setOptions((o) => ({ ...o, hasHeader: e.target.checked }))} />
          The first row is a header
        </label>
        <ColumnSelect label="Date" header={header} value={map.date} onChange={set('date')} />
        <ColumnSelect label="Description" header={header} value={map.description} onChange={set('description')} optional />
        <Field label="Amounts are in">
          {(p) => (
            <Select {...p} value={options.mode} onChange={(e) => setOptions((o) => ({ ...o, mode: e.target.value }))}>
              <option value="signed">One column (money out is negative)</option>
              <option value="split">Two columns (money out / money in)</option>
            </Select>
          )}
        </Field>
        {options.mode === 'signed' ? (
          <>
            <ColumnSelect label="Amount" header={header} value={map.amount} onChange={set('amount')} />
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4 accent-[#0e0f0c]"
                checked={!options.negativeIsSpending}
                onChange={(e) => setOptions((o) => ({ ...o, negativeIsSpending: !e.target.checked }))}
              />
              My bank shows spending as positive numbers
            </label>
          </>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <ColumnSelect label="Money out" header={header} value={map.moneyOut} onChange={set('moneyOut')} optional />
            <ColumnSelect label="Money in" header={header} value={map.moneyIn} onChange={set('moneyIn')} optional />
          </div>
        )}
        <ColumnSelect label="Category (optional)" header={header} value={map.category} onChange={set('category')} optional />
        <Field label="Import into account" hint="Categories are matched by name; others go to “Other”.">
          {(p) => (
            <Select {...p} value={options.accountId} onChange={(e) => setOptions((o) => ({ ...o, accountId: e.target.value }))}>
              <option value="">Default account</option>
              {accounts
                .filter((a) => !a.archived)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </Select>
          )}
        </Field>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onBack}>
            Back
          </Button>
          <Button className="flex-1" onClick={onNext} disabled={!ready} loading={loading}>
            Preview
          </Button>
        </div>
      </Card>
      <Card className="overflow-x-auto">
        <CardTitle>First rows of your file</CardTitle>
        <table className="mt-3 w-full min-w-[420px] border-collapse text-[13px]">
          <thead>
            <tr>
              {header.map((h, i) => (
                <th key={i} className="border-b border-line px-2 py-2 text-left font-medium text-muted2">
                  {h || `Column ${i + 1}`}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sample.map((r, ri) => (
              <tr key={ri}>
                {header.map((_, i) => (
                  <td key={i} className="max-w-48 truncate border-b border-line px-2 py-2">
                    {r[i]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

function PreviewStep({ preview, options, setOptions, onBack, onImport, loading }) {
  const { rows, summary } = preview;
  const [filter, setFilter] = useState('all');
  const shown = useMemo(
    () => rows.filter((r) => (filter === 'errors' ? r.errors.length : filter === 'duplicates' ? !r.errors.length && r.duplicate : true)).slice(0, 300),
    [rows, filter],
  );
  const toImport = summary.valid - (options.skipDuplicates ? summary.duplicates : 0);

  return (
    <>
      <section className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-4">
        {[
          ['Ready to import', toImport, 'ok'],
          ['Possible duplicates', summary.duplicates, 'warn'],
          ['Errors', summary.invalid, 'bad'],
        ].map(([l, v, tone]) => (
          <div key={l} className="rounded-3xl bg-card p-5">
            <Tag tone={tone}>{l}</Tag>
            <div className="mt-3 text-2xl font-semibold">{v}</div>
          </div>
        ))}
        <div className="rounded-3xl bg-card p-5 text-sm">
          <div className="text-muted">Money in / out</div>
          <div className="mt-2 font-mono text-gain">+{formatGBP(summary.income)}</div>
          <div className="font-mono">−{formatGBP(summary.expenses)}</div>
        </div>
      </section>

      <Card className="px-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
          <div className="flex gap-1.5">
            {[
              ['all', `All ${summary.total}`],
              ['duplicates', `Duplicates ${summary.duplicates}`],
              ['errors', `Errors ${summary.invalid}`],
            ].map(([v, l]) => (
              <button key={v} type="button" onClick={() => setFilter(v)} className={cn('rounded-full px-3 py-1.5 text-[13px]', filter === v ? 'bg-ink text-inkfg' : 'bg-soft')}>
                {l}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-[#0e0f0c]" checked={options.skipDuplicates} onChange={(e) => setOptions((o) => ({ ...o, skipDuplicates: e.target.checked }))} />
            Skip possible duplicates
          </label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-sm">
            <thead>
              <tr className="text-left text-[11px] tracking-[0.08em] text-muted2 uppercase">
                <th className="py-2 font-medium">Date</th>
                <th className="py-2 font-medium">Description</th>
                <th className="py-2 font-medium">Category</th>
                <th className="py-2 text-right font-medium">Amount</th>
                <th className="py-2 text-right font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.index} className={cn('border-t border-line', r.errors.length && 'text-muted')}>
                  <td className="py-2 whitespace-nowrap">{r.date ? formatDate(r.date) : '—'}</td>
                  <td className="max-w-64 truncate py-2">{r.description || '—'}</td>
                  <td className="py-2">
                    {r.categoryName ?? '—'}
                    {r.categoryName && !r.categoryMatched && <span className="text-xs text-muted2"> (default)</span>}
                  </td>
                  <td className={cn('py-2 text-right font-mono', r.type === 'income' && 'text-gain')}>
                    {r.amount != null ? `${r.type === 'income' ? '+' : '−'}${formatGBP(r.amount)}` : '—'}
                  </td>
                  <td className="py-2 text-right">
                    {r.errors.length ? (
                      <span className="text-xs text-bad-fg">{r.errors.join('; ')}</span>
                    ) : r.duplicate ? (
                      <Tag tone="warn">Duplicate?</Tag>
                    ) : (
                      <Tag tone="ok">OK</Tag>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length > 300 && <p className="py-3 text-xs text-muted2">Showing the first 300 rows.</p>}
      </Card>

      <div className="flex gap-2">
        <Button variant="outline" onClick={onBack}>
          Back
        </Button>
        <Button variant="lime" className="flex-1" onClick={onImport} disabled={toImport === 0} loading={loading}>
          Import {toImport} transactions
        </Button>
      </div>
    </>
  );
}
