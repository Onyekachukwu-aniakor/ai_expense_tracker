import { passwordScore, STRENGTH } from '@/lib/validation';
import { cn } from '@/lib/cn';

export function strengthLabel(password) {
  const score = passwordScore(password);
  return password ? { text: STRENGTH[score], good: score >= 3 } : null;
}

/** Four-segment meter under the password field (from the design). */
export function PasswordStrength({ password }) {
  const score = passwordScore(password);
  return (
    <div className="-mt-2 flex gap-1" aria-hidden="true">
      {[1, 2, 3, 4].map((i) => (
        <span key={i} className={cn('h-1 flex-1 rounded-full', i <= score ? (score >= 3 ? 'bg-[#9fcf3a]' : 'bg-hot') : 'bg-track')} />
      ))}
    </div>
  );
}
