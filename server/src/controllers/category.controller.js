import { audit, pick } from '../services/audit.service.js';
import { Category } from '../models/index.js';
import { HttpError, notFound } from '../utils/HttpError.js';

async function findCategory(req, id = req.params.categoryId) {
  const category = await Category.findOne({ _id: id, workspaceId: req.workspace._id });
  if (!category) throw notFound('Category');
  return category;
}

/** Subcategories are one level deep and must have the same type as their parent. */
async function checkParent(req, parentId, type, selfId) {
  if (!parentId) return;
  if (selfId && String(parentId) === String(selfId)) throw new HttpError(400, "A category can't be its own parent");
  const parent = await findCategory(req, parentId);
  if (parent.parentId) throw new HttpError(400, 'Subcategories can only be one level deep');
  if (parent.type !== type) throw new HttpError(400, `Parent must be an ${type} category`);
  if (selfId && (await Category.exists({ workspaceId: req.workspace._id, parentId: selfId }))) {
    throw new HttpError(400, 'A category with subcategories cannot become a subcategory');
  }
}

// GET /api/w/:workspaceId/categories?type=expense&includeArchived=true
export async function listCategories(req, res) {
  const { type, includeArchived } = req.valid.query;
  const filter = { workspaceId: req.workspace._id };
  if (type) filter.type = type;
  if (!includeArchived) filter.archived = false;
  const categories = await Category.find(filter).sort({ type: 1, name: 1 });
  res.json({ categories });
}

// POST /api/w/:workspaceId/categories
export async function createCategory(req, res) {
  await checkParent(req, req.body.parentId, req.body.type);
  const category = await Category.create({ ...req.body, workspaceId: req.workspace._id });
  await audit(req, { action: 'category.create', entity: 'category', entityId: category._id, summary: `Added ${category.type} category "${category.name}"` });
  res.status(201).json({ category });
}

// PATCH /api/w/:workspaceId/categories/:categoryId  (archive with { "archived": true })
export async function updateCategory(req, res) {
  const category = await findCategory(req);
  if (req.body.parentId !== undefined) await checkParent(req, req.body.parentId, category.type, category._id);
  const before = pick(category, ['name', 'color', 'archived', 'parentId']);
  Object.assign(category, req.body);
  await category.save();
  await audit(req, { action: 'category.update', entity: 'category', entityId: category._id, summary: `${req.body.archived ? 'Archived' : 'Changed'} category "${category.name}"`, before, after: pick(category, ['name', 'color', 'archived', 'parentId']) });
  res.json({ category });
}
