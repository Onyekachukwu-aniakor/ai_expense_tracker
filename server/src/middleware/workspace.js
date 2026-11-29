import mongoose from 'mongoose';
import { Membership, Workspace } from '../models/index.js';
import { HttpError } from '../utils/HttpError.js';

/**
 * For routes under /api/w/:workspaceId. Checks the signed-in user belongs to
 * the workspace and sets req.workspace and req.membership. Every query in a
 * workspace controller must then filter by req.workspace._id.
 */
export async function loadWorkspace(req, _res, next) {
  const { workspaceId } = req.params;
  if (!mongoose.isValidObjectId(workspaceId)) throw new HttpError(404, 'Workspace not found');

  const membership = await Membership.findOne({ workspaceId, userId: req.user._id });
  // Same 404 whether it doesn't exist or the user isn't a member, so IDs can't be probed.
  if (!membership) throw new HttpError(404, 'Workspace not found');

  const workspace = await Workspace.findById(workspaceId);
  if (!workspace) throw new HttpError(404, 'Workspace not found');

  req.workspace = workspace;
  req.membership = membership;
  next();
}

/** Allow only these membership roles. Use after loadWorkspace. */
export const requireRole =
  (...roles) =>
  (req, _res, next) => {
    if (!roles.includes(req.membership.role)) {
      throw new HttpError(403, 'You do not have permission to do this');
    }
    next();
  };

// Role groups (scope §4)
export const SEES_EVERYTHING = ['owner', 'admin', 'finance', 'auditor'];
export const MANAGES_MONEY = ['owner', 'admin', 'finance']; // income, accounts, budgets, transfers
export const MANAGES_SETTINGS = ['owner', 'admin']; // categories, workspace settings
export const CAN_WRITE = ['owner', 'admin', 'finance', 'member']; // everyone except auditor

export const isIndividual = (req) => req.workspace.type === 'individual';
export const seesEverything = (req) => isIndividual(req) || SEES_EVERYTHING.includes(req.membership.role);
