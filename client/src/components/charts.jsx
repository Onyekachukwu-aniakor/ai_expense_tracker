import { Area, AreaChart, Bar, BarChart, CartesianGrid, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { bucketLabel, formatGBP, formatGBPCompact } from '@/lib/format';

// Recharts styled like the design. Colours come from the theme variables, so
// charts follow Light/Dark/Ocean. Each chart has a text summary for screen readers.

const axis = { fontFamily: 'Geist Mono, monospace', fontSize: 11, fill: 'var(--muted2)' };

function ChartTooltip({ active, payload, label, labelFormatter }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-line bg-card px-3 py-2 text-xs shadow-[0_8px_24px_rgba(14,15,12,.12)]">
      {label != null && <div className="mb-1 font-mono text-muted2">{labelFormatter ? labelFormatter(label) : label}</div>}
      {payload.map((p) => (
        <div key={p.dataKey ?? p.name} className="flex items-center gap-2">
          <span className="size-2 rounded-sm" style={{ background: p.color ?? p.payload?.fill }} />
          <span className="text-muted">{p.name}</span>
          <span className="ml-auto pl-3 font-mono">{formatGBP(p.value)}</span>
        </div>
      ))}
    </div>
  );
}

/** Income (ink) vs spent (lime) per day or month. */
export function CashFlowChart({ data, incomeLabel = 'Income' }) {
  const rows = data.map((d) => ({ ...d, label: bucketLabel(d.key) }));
  const totalIn = data.reduce((s, d) => s + d.income, 0);
  const totalOut = data.reduce((s, d) => s + d.expenses, 0);
  return (
    <figure className="m-0 mt-5 h-[220px]" aria-label={`Cash flow: ${formatGBP(totalIn)} in, ${formatGBP(totalOut)} out`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} barGap={3} barCategoryGap={rows.length > 14 ? '20%' : '30%'} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--track)" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={axis} interval="preserveStartEnd" minTickGap={12} />
          <YAxis tickLine={false} axisLine={false} tick={axis} tickFormatter={formatGBPCompact} width={52} />
          <Tooltip content={<ChartTooltip />} cursor={{ fill: 'var(--soft)' }} />
          <Bar dataKey="income" name={incomeLabel} fill="var(--ink)" radius={[6, 6, 2, 2]} maxBarSize={14} />
          <Bar dataKey="expenses" name="Spent" fill="var(--accent)" radius={[6, 6, 2, 2]} maxBarSize={14} />
        </BarChart>
      </ResponsiveContainer>
    </figure>
  );
}

/** Monthly spending for the last 6 months. */
export function TrendChart({ data }) {
  const rows = data.map((d) => ({ ...d, label: bucketLabel(d.month) }));
  return (
    <figure className="m-0 mt-5 h-[200px]" aria-label={`Monthly spending: ${rows.map((r) => `${r.label} ${formatGBP(r.expenses)}`).join(', ')}`}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={rows} margin={{ top: 6, right: 6, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="spendfill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--accent)" stopOpacity={0.55} />
              <stop offset="1" stopColor="var(--accent)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--track)" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={axis} />
          <YAxis tickLine={false} axisLine={false} tick={axis} tickFormatter={formatGBPCompact} width={52} />
          <Tooltip content={<ChartTooltip />} cursor={{ stroke: 'var(--line2)', strokeDasharray: '2 4' }} />
          <Area type="monotone" dataKey="expenses" name="Spent" stroke="var(--ink)" strokeWidth={2.5} fill="url(#spendfill)" dot={{ r: 3, fill: 'var(--ink)' }} activeDot={{ r: 5 }} />
        </AreaChart>
      </ResponsiveContainer>
    </figure>
  );
}

const DONUT = ['var(--ink)', 'var(--accent)', '#9aa0ff', 'var(--line2)'];

/** Top three categories plus "Other", with a legend that lists amounts and percentages. */
export function CategoryDonut({ categories, total, sub }) {
  const top = categories.slice(0, 3);
  const rest = categories.slice(3).reduce((s, c) => s + c.total, 0);
  const rows = [...top.map((c) => ({ name: c.name, total: c.total })), ...(rest > 0 ? [{ name: 'Other', total: rest }] : [])].map((r, i) => ({
    ...r,
    fill: DONUT[i],
    percent: total ? Math.round((r.total / total) * 100) : 0,
  }));

  return (
    <>
      <div className="relative size-[200px] self-center">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={rows} dataKey="total" nameKey="name" innerRadius={64} outerRadius={94} startAngle={90} endAngle={-270} stroke="none" isAnimationActive={false} />
            <Tooltip content={<ChartTooltip />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <div className="text-[26px] font-semibold tracking-[-0.035em]">{formatGBP(total).replace(/\.\d\d$/, '')}</div>
            <div className="text-xs text-muted">{sub}</div>
          </div>
        </div>
      </div>
      <ul className="m-0 flex list-none flex-col gap-3 p-0 text-sm">
        {rows.map((r) => (
          <li key={r.name} className="flex items-center gap-2.5">
            <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: r.fill }} />
            <span className="truncate">{r.name}</span>
            <span className="ml-auto font-mono text-[13px]">{formatGBP(r.total)}</span>
            <span className="w-[38px] text-right text-xs text-muted2">{r.percent}%</span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Half-circle gauge for "% of budget spent": green < 80, amber 80–99, red ≥ 100 (scope §7). */
export function BudgetGauge({ percent, status }) {
  const p = Math.max(0, Math.min(percent, 100));
  const color = status === 'red' ? '#c2381a' : status === 'amber' ? '#ff7a59' : '#5f8f1f';
  const len = Math.PI * 40; // half-circle, r = 40
  return (
    <div className="relative h-[62px] w-[110px] shrink-0" role="meter" aria-label="Budget spent" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p)} aria-valuetext={`${percent}% of budget spent`}>
      <svg viewBox="0 0 100 56" className="h-full w-full">
        <path d="M10 50 A40 40 0 0 1 90 50" fill="none" stroke="var(--track)" strokeWidth="10" strokeLinecap="round" />
        <path d="M10 50 A40 40 0 0 1 90 50" fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(p / 100) * len} ${len}`} />
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center font-mono text-sm font-medium" style={{ color }}>
        {Math.round(percent)}%
      </div>
    </div>
  );
}
