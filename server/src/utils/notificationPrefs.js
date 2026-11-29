// Notification triggers and their default channels (scope §10). Users change them
// in Settings; what they save is merged over these defaults.
export const PREF_DEFAULTS = {
  budget_alerts: { inApp: true, email: true },
  income_alerts: { inApp: true, email: true },
  approval_requests: { inApp: true, email: true },
  approval_outcomes: { inApp: true, email: true },
  approval_reminders: { inApp: true, email: true },
  reimbursed: { inApp: true, email: true },
  upcoming_bills: { inApp: true, email: true },
  recurring_posted: { inApp: true, email: false }, // in-app only
  large_expense: { inApp: false, email: false, threshold: 50000 }, // off; £500 by default
  weekly_summary: { email: true }, // email only
  member_joined: { inApp: true, email: false },
};

/** Channels a trigger can use (some are in-app only or email only). */
export const CHANNELS = {
  recurring_posted: ['inApp'],
  weekly_summary: ['email'],
};

/** Notification type → preference key. Types not listed (e.g. ownership transfer) are always on, both channels. */
export const TYPE_TO_PREF = {
  budget_warning: 'budget_alerts',
  budget_exceeded: 'budget_alerts',
  income_warning: 'income_alerts',
  income_exceeded: 'income_alerts',
  approval_requested: 'approval_requests',
  approval_approved: 'approval_outcomes',
  approval_returned: 'approval_outcomes',
  approval_rejected: 'approval_outcomes',
  approval_reminder: 'approval_reminders',
  reimbursed: 'reimbursed',
  bill_upcoming: 'upcoming_bills',
  recurring_posted: 'recurring_posted',
  large_expense: 'large_expense',
  member_joined: 'member_joined',
};

export function resolvePrefs(user) {
  const saved = user?.notificationPrefs ?? {};
  return Object.fromEntries(Object.entries(PREF_DEFAULTS).map(([k, d]) => [k, { ...d, ...(saved[k] ?? {}) }]));
}

/** { inApp, email } for a notification type and user. */
export function channelsFor(user, type) {
  const key = TYPE_TO_PREF[type];
  if (!key) return { inApp: true, email: true };
  const p = resolvePrefs(user)[key];
  const allowed = CHANNELS[key] ?? ['inApp', 'email'];
  return { inApp: allowed.includes('inApp') && !!p.inApp, email: allowed.includes('email') && !!p.email };
}
