import { Link } from 'react-router';

/**
 * Development only: without RESEND_API_KEY the API returns the email token in a
 * `dev` field instead of sending an email. This shows the link you'd have received.
 */
export function DevTokenLink({ data, path, children }) {
  const token = data?.dev?.token;
  if (!import.meta.env.DEV || !token) return null;
  return (
    <div className="rounded-xl border border-dashed border-line2 bg-card px-3.5 py-2.5 text-xs text-muted">
      <span className="font-mono tracking-wide uppercase">Dev mode</span> · No email service is set up, so here's the link:{' '}
      <Link className="font-medium text-text underline" to={`${path}?token=${encodeURIComponent(token)}`}>
        {children}
      </Link>
    </div>
  );
}
