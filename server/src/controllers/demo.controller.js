import { Session } from '../models/index.js';
import { HttpError } from '../utils/HttpError.js';
import { startSession } from '../services/session.service.js';
import { createDemo, demoIdentity } from '../services/demo.service.js';
import { listUserWorkspaces } from '../services/workspace.service.js';

// POST /api/demo/start  — no sign-up needed; signs in as Finance in a fresh demo company
export async function startDemo(req, res) {
  const { user, demoExpiresAt } = await createDemo();
  await startSession(req, res, user._id, { days: 1 });
  res.status(201).json({
    message: "You're viewing a demo. Changes are deleted after 24 hours.",
    user,
    workspaces: await listUserWorkspaces(user._id),
    demoExpiresAt,
  });
}

// POST /api/demo/switch-role   body: { role: 'member' | 'line_manager' | 'finance' }
// Swaps the session to the matching identity in the same demo copy (scope §12).
export async function switchDemoRole(req, res) {
  const target = await demoIdentity(req.user, req.body.role);
  if (!target) throw new HttpError(400, 'Role switching only works in the company demo', { code: 'NOT_DEMO' });
  await Session.deleteOne({ _id: req.sessionId });
  await startSession(req, res, target._id, { days: 1 });
  res.json({ user: target, workspaces: await listUserWorkspaces(target._id) });
}
