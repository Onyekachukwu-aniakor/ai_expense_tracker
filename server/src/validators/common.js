import { z } from 'zod';

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid id');
export const pence = z.number({ error: 'Amount must be a number of pence, e.g. 1250 for £12.50' }).int('Amount must be whole pence').positive();
export const period = z.enum(['daily', 'weekly', 'monthly', 'yearly']);

export const idParam = (name = 'id') => z.object({ [name]: objectId }).loose();

// Query-string helpers (values arrive as strings)
export const queryBool = z.enum(['true', 'false']).transform((v) => v === 'true');
export const queryDate = z.coerce.date();
