import { env } from '../config/env.js';
import { Notification, User, Workspace } from '../models/index.js';
import { sendNotificationEmail } from '../utils/email.js';
import { channelsFor } from '../utils/notificationPrefs.js';

/**
 * Notifies users in-app and/or by email, following each person's notification
 * preferences (scope §10). Demo users never get emails. Email failures are logged,
 * never thrown, so they can't break the request that triggered them.
 */
export async function notify(workspaceId, userIds, { type, title, body = '', link = null }) {
  const unique = [...new Set(userIds.filter(Boolean).map(String))];
  if (!unique.length) return;
  const users = await User.find({ _id: { $in: unique } }, { email: 1, firstName: 1, notificationPrefs: 1, isDemo: 1 }).lean();

  const inApp = [];
  const emails = [];
  for (const u of users) {
    const ch = channelsFor(u, type);
    if (ch.inApp) inApp.push({ workspaceId, userId: u._id, type, title, body, link });
    if (ch.email && !u.isDemo) emails.push(u);
  }
  if (inApp.length) await Notification.insertMany(inApp);
  if (emails.length) {
    const ws = await Workspace.findById(workspaceId, { name: 1 }).lean();
    for (const u of emails) {
      try {
        await sendNotificationEmail({ to: u.email, firstName: u.firstName, workspaceName: ws?.name, title, body, url: link ? `${env.APP_URL}${link}` : env.APP_URL });
      } catch (err) {
        console.error('Notification email failed:', err?.message);
      }
    }
  }
}
