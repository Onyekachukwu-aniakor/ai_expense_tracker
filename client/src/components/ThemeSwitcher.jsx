import { THEMES, useTheme } from '@/context/ThemeContext';
import { cn } from '@/lib/cn';

/** Swatch buttons. `compact` shows Light/Dark/Ocean (top bar); otherwise all four with labels. */
export function ThemeSwitcher({ compact = false }) {
  const { theme, setTheme } = useTheme();
  const list = compact ? THEMES.filter((t) => t.id !== 'system') : THEMES;

  if (compact) {
    return (
      <div role="radiogroup" aria-label="Theme" className="flex h-11 items-center gap-0.5 rounded-full border border-line bg-card p-1">
        {list.map((t) => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={theme === t.id}
            title={t.label}
            aria-label={t.label}
            onClick={() => setTheme(t.id)}
            className={cn('grid size-[34px] place-items-center rounded-full', theme === t.id && 'shadow-[inset_0_0_0_2px_var(--text)]')}
          >
            <span className="size-5 rounded-full" style={{ background: t.swatch }} />
          </button>
        ))}
      </div>
    );
  }

  return (
    <div role="radiogroup" aria-label="Theme" className="grid grid-cols-2 gap-2">
      {list.map((t) => (
        <button
          key={t.id}
          type="button"
          role="radio"
          aria-checked={theme === t.id}
          onClick={() => setTheme(t.id)}
          className={cn(
            'flex items-center gap-3 rounded-2xl border bg-card p-3 text-left text-sm font-medium',
            theme === t.id ? 'border-2 border-text' : 'border-line hover:bg-soft',
          )}
        >
          <span className="size-7 shrink-0 rounded-full" style={{ background: t.swatch }} />
          {t.label}
        </button>
      ))}
    </div>
  );
}
