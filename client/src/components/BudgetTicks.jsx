import { formatGBP } from '@/lib/format';

const TICKS = 20;

/** The design's 20-tick budget bar: ink while under 80%, coral from 80%. */
export function BudgetTicks({ name, spent, amount }) {
  const ratio = amount > 0 ? spent / amount : 0;
  const on = Math.min(Math.round(ratio * TICKS), TICKS);
  const hot = ratio >= 0.8;
  const percent = Math.round(ratio * 100);
  return (
    <div>
      <div className="flex justify-between gap-3 text-sm">
        <span className="truncate font-medium">{name}</span>
        <span className="shrink-0 font-mono text-xs whitespace-nowrap text-muted">
          {formatGBP(spent)} / {formatGBP(amount)}
        </span>
      </div>
      <div
        className="mt-2.5 flex gap-[3px]"
        role="meter"
        aria-label={`${name} budget used`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(percent, 100)}
        aria-valuetext={`${percent}% used`}
      >
        {Array.from({ length: TICKS }, (_, i) => (
          <div key={i} className={`h-[18px] flex-1 rounded-[3px] ${i < on ? (hot ? 'bg-hot' : 'bg-ink') : 'bg-track'}`} />
        ))}
      </div>
    </div>
  );
}
