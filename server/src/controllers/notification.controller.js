import { Notification } from '../models/index.js';

// GET /api/w/:workspaceId/notifications?unread=true&limit=30
export async function listNotifications(req, res) {
  const { unread, limit } = req.valid.query;
  const base = { workspaceId: req.workspace._id, userId: req.user._id };
  const filter = unread ? { ...base, readAt: null } : base;
  const [notifications, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).limit(limit),
    Notification.countDocuments({ ...base, readAt: null }),
  ]);
  res.json({ notifications, unreadCount });
}

// POST /api/w/:workspaceId/notifications/read   body: { "ids": [...] } or { "all": true }
export async function markRead(req, res) {
  const filter = { workspaceId: req.workspace._id, userId: req.user._id, readAt: null };
  if (!req.body.all) filter._id = { $in: req.body.ids ?? [] };
  const { modifiedCount } = await Notification.updateMany(filter, { readAt: new Date() });
  const unreadCount = await Notification.countDocuments({ workspaceId: req.workspace._id, userId: req.user._id, readAt: null });
  res.json({ marked: modifiedCount, unreadCount });
}
