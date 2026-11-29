import request from 'supertest';
import app from '../src/app.js';

export const PASSWORD = 'Sup3r-Secret!x';
export const today = () => new Date().toISOString().slice(0, 10);
export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

let counter = 0;
export const uniqueEmail = (name = 'user') => `${name.toLowerCase()}+${Date.now()}${counter++}@example.com`;

/** A supertest agent keeps the session cookie between requests, like a browser. */
export const agent = () => request.agent(app);
export const anon = () => request(app);

/** Registers, verifies (dev token) and signs in. Returns { agent, email, user, ws, W }. */
export async function signUp({ first = 'Test', type = 'individual', companyName } = {}) {
  const a = agent();
  const email = uniqueEmail(first);
  const reg = await a.post('/api/auth/register').send({ firstName: first, lastName: 'Tester', email, password: PASSWORD, accountType: type, companyName });
  if (reg.status !== 201) throw new Error(`register failed: ${JSON.stringify(reg.body)}`);
  await a.post('/api/auth/verify-email').send({ token: reg.body.dev.token });
  const login = await a.post('/api/auth/login').send({ email, password: PASSWORD });
  if (login.status !== 200) throw new Error(`login failed: ${JSON.stringify(login.body)}`);
  const ws = login.body.workspaces[0].id;
  return { agent: a, email, user: login.body.user, ws, W: `/api/w/${ws}` };
}

/** Invites a new user into the owner's company with a role and makes them accept. */
export async function join(owner, { first, role, ...extra }) {
  const u = await signUp({ first });
  const inv = await owner.agent.post(`${owner.W}/invites`).send({ email: u.email, role, ...extra });
  if (inv.status !== 201) throw new Error(`invite failed: ${JSON.stringify(inv.body)}`);
  await u.agent.post(`/api/invites/${inv.body.dev.token}/accept`);
  return { ...u, ws: owner.ws, W: owner.W };
}

export async function firstCategory(u, type = 'expense', name) {
  const res = await u.agent.get(`${u.W}/categories?type=${type}`);
  return name ? res.body.categories.find((c) => c.name === name) : res.body.categories[0];
}

/** Uploads a receipt through the local storage path (Cloudinary is off in tests). */
export async function uploadReceipt(u, { type = 'image/png', body = PNG } = {}) {
  const res = await u.agent.post(`/api/uploads?kind=receipt&workspaceId=${u.ws}`).set('Content-Type', type).send(body);
  if (res.status !== 201) throw new Error(`upload failed: ${JSON.stringify(res.body)}`);
  return res.body.upload.id;
}
