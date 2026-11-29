// Sends email through Resend. Without RESEND_API_KEY (development), emails are
// printed in the server terminal instead.
import { Resend } from 'resend';
import { env } from '../config/env.js';

const resend = env.emailEnabled ? new Resend(env.RESEND_API_KEY) : null;

export async function sendEmail({ to, subject, html, text }) {
  if (!resend) {
    if (env.NODE_ENV === 'test') return { delivered: false }; // keep test output quiet
    console.log(`\n[email:dev] To: ${to}\n[email:dev] Subject: ${subject}\n[email:dev] ${text}\n`);
    return { delivered: false };
  }
  const { error } = await resend.emails.send({ from: env.MAIL_FROM, to, subject, html, text });
  if (error) {
    // Don't fail the request because of email; log it so it can be investigated.
    console.error('Resend error:', error);
    return { delivered: false };
  }
  return { delivered: true };
}

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const layout = (heading, body, buttonText, url) => `
  <div style="font-family:system-ui,sans-serif;max-width:480px;margin:auto;padding:24px">
    <h2 style="margin:0 0 12px">${heading}</h2>
    <p>${body}</p>
    <p><a href="${url}" style="display:inline-block;background:#0e0f0c;color:#d4f25a;padding:11px 20px;border-radius:999px;text-decoration:none;font-weight:600">${buttonText}</a></p>
    <p style="color:#64748b;font-size:13px">Or paste this link into your browser:<br>${url}</p>
  </div>`;

export function sendVerificationEmail(user, token) {
  const url = `${env.APP_URL}/verify-email?token=${token}`;
  return sendEmail({
    to: user.email,
    subject: 'Verify your email – Expense_Tracker',
    text: `Hi ${user.firstName}, verify your email: ${url}`,
    html: layout(`Hi ${escapeHtml(user.firstName)},`, 'Please confirm your email address to activate your account.', 'Verify email', url),
  });
}

/** In-app notification, also sent by email when the user's preferences allow it. */
export function sendNotificationEmail({ to, firstName, workspaceName, title, body, url }) {
  const prefix = workspaceName ? `[${workspaceName}] ` : '';
  return sendEmail({
    to,
    subject: `${prefix}${title}`,
    text: `Hi ${firstName},\n\n${title}${body ? `\n${body}` : ''}\n\nOpen Expense_Tracker: ${url}\n\nChange which emails you get in Settings › Notifications.`,
    html: layout(
      escapeHtml(title),
      `${body ? `${escapeHtml(body)}<br><br>` : ''}<span style="color:#64748b;font-size:13px">${workspaceName ? `Workspace: ${escapeHtml(workspaceName)}. ` : ''}Change which emails you get in Settings › Notifications.</span>`,
      'Open Expense_Tracker',
      url,
    ),
  });
}

/** Monday summary: rows = [label, value] pairs. */
export function sendWeeklySummaryEmail({ to, firstName, workspaceName, rows, highlights, url }) {
  const table = rows
    .map(([k, v]) => `<tr><td style="padding:6px 12px 6px 0;color:#64748b">${escapeHtml(k)}</td><td style="padding:6px 0;font-weight:600">${escapeHtml(v)}</td></tr>`)
    .join('');
  const list = highlights.length ? `<ul style="padding-left:18px">${highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join('')}</ul>` : '';
  return sendEmail({
    to,
    subject: `Your week in ${workspaceName} – Expense_Tracker`,
    text: `Hi ${firstName}, here's last week in ${workspaceName}:\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n${highlights.join('\n')}\n\n${url}`,
    html: layout(`Your week in ${escapeHtml(workspaceName)}`, `<table>${table}</table>${list}`, 'See the dashboard', url),
  });
}

/** Ownership transfer request (always sent). */
export function sendOwnershipEmail({ to, firstName, fromName, workspaceName, url }) {
  return sendEmail({
    to,
    subject: `${fromName} wants to make you the Owner of ${workspaceName} – Expense_Tracker`,
    text: `Hi ${firstName}, ${fromName} asked to transfer ownership of ${workspaceName} to you. Accept or decline in Settings: ${url}`,
    html: layout(`Become the Owner of ${escapeHtml(workspaceName)}?`, `${escapeHtml(fromName)} asked to transfer ownership to you. You'll be able to manage everything, including deleting the workspace. They'll become an Admin.`, 'Review the request', url),
  });
}

const ROLE_LABEL = { admin: 'an Admin', finance: 'Finance', member: 'a Member', auditor: 'an Auditor' };

export function sendInviteEmail({ email, inviter, workspace, role, token }) {
  const url = `${env.APP_URL}/invite/${token}`;
  const who = `${inviter.firstName} ${inviter.lastName}`;
  return sendEmail({
    to: email,
    subject: `${who} invited you to ${workspace.name} – Expense_Tracker`,
    text: `${who} invited you to join ${workspace.name} as ${ROLE_LABEL[role] ?? role}. Accept (valid for 7 days): ${url}`,
    html: layout(
      `You're invited to ${escapeHtml(workspace.name)}`,
      `${escapeHtml(who)} invited you to join as ${ROLE_LABEL[role] ?? escapeHtml(role)}. The link expires in 7 days.`,
      'Accept invite',
      url,
    ),
  });
}

export function sendPasswordResetEmail(user, token) {
  const url = `${env.APP_URL}/reset-password?token=${token}`;
  return sendEmail({
    to: user.email,
    subject: 'Reset your password – Expense_Tracker',
    text: `Hi ${user.firstName}, reset your password (valid for 30 minutes): ${url}`,
    html: layout(`Hi ${escapeHtml(user.firstName)},`, 'Use the button below to set a new password. The link expires in 30 minutes and works once.', 'Reset password', url),
  });
}
