import { describe, expect, it } from 'vitest';
import { agent, anon, PASSWORD, signUp, uniqueEmail } from './helpers.js';

describe('auth', () => {
  it('registers, blocks sign-in until verified, then signs in', async () => {
    const a = agent();
    const email = uniqueEmail('ann');
    const reg = await a.post('/api/auth/register').send({ firstName: 'Ann', lastName: 'Lee', email, password: PASSWORD, accountType: 'individual' });
    expect(reg.status).toBe(201);
    expect(reg.body.user.passwordHash).toBeUndefined();

    const early = await a.post('/api/auth/login').send({ email, password: PASSWORD });
    expect(early.status).toBe(403);
    expect(early.body.code).toBe('EMAIL_NOT_VERIFIED');

    expect((await a.post('/api/auth/verify-email').send({ token: reg.body.dev.token })).status).toBe(200);
    expect((await a.post('/api/auth/verify-email').send({ token: reg.body.dev.token })).status).toBe(400); // single use

    const login = await a.post('/api/auth/login').send({ email, password: PASSWORD });
    expect(login.status).toBe(200);
    expect(login.headers['set-cookie'][0]).toMatch(/sid=.*HttpOnly/i);
    expect((await a.get('/api/me')).body.user.email).toBe(email);
  });

  it('rejects weak passwords, duplicate emails and wrong passwords', async () => {
    const u = await signUp({ first: 'Ben' });
    const weak = await anon().post('/api/auth/register').send({ firstName: 'B', lastName: 'B', email: uniqueEmail('b'), password: 'password', accountType: 'individual' });
    expect(weak.status).toBe(400);
    const dup = await anon().post('/api/auth/register').send({ firstName: 'B', lastName: 'B', email: u.email, password: PASSWORD, accountType: 'individual' });
    expect(dup.body.code).toBe('EMAIL_TAKEN');
    const wrong = await anon().post('/api/auth/login').send({ email: u.email, password: 'Wrong-pass1!' });
    expect(wrong.status).toBe(401);
  });

  it('resets a password and signs out every device', async () => {
    const u = await signUp({ first: 'Cat' });
    const forgot = await anon().post('/api/auth/forgot-password').send({ email: u.email });
    const reset = await anon().post('/api/auth/reset-password').send({ token: forgot.body.dev.token, password: 'N3w-Password!x' });
    expect(reset.status).toBe(200);
    expect((await u.agent.get('/api/me')).status).toBe(401);
    expect((await anon().post('/api/auth/login').send({ email: u.email, password: 'N3w-Password!x' })).status).toBe(200);
  });

  it('logs out', async () => {
    const u = await signUp({ first: 'Dan' });
    expect((await u.agent.post('/api/auth/logout')).status).toBe(200);
    expect((await u.agent.get('/api/me')).status).toBe(401);
  });

  it('refuses cross-site POSTs (origin check)', async () => {
    const res = await anon().post('/api/auth/login').set('Origin', 'https://evil.example').send({ email: 'x@y.z', password: 'x' });
    expect(res.status).toBe(403);
  });
});
