import { runInNewContext } from 'node:vm';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

import { createApp } from '../src/app.js';

const app = createApp();

describe('household admin portal', () => {
  it('serves the sign-in page and its same-origin assets with the content security policy', async () => {
    await request(app).get('/admin').expect(301).expect('Location', '/admin/');
    const page = await request(app).get('/admin/').expect(200).expect('Content-Type', /text\/html/);
    expect(page.headers['content-security-policy']).toContain("script-src 'self'");
    expect(page.text).toContain('Household admin');
    expect(page.text).toContain('src="/admin/portal.js"');
    expect(page.text).toContain('src="/admin/logo.png"');
    await request(app).get('/admin/logo.png').expect(200).expect('Content-Type', /image\/png/);
    await request(app).get('/admin/portal.js').expect(200).expect('Content-Type', /javascript/);
    await request(app).get('/admin/portal.css').expect(200).expect('Content-Type', /text\/css/);
  });

  it('keeps household data and admin actions authenticated', async () => {
    await request(app).get('/api/v1/apartments').expect(401);
    await request(app).post('/api/v1/apartments/example/invite-code/rotate').expect(401);
  });

  it('loads the admin household from the same membership response as mobile', async () => {
    const script = await request(app).get('/admin/portal.js').expect(200);
    const user = { id: 'user-1', displayName: 'Household admin' };
    const routes = {
      '/api/v1/auth/login': { user, accessToken: 'test-access', refreshToken: 'test-refresh' },
      '/api/v1/me': {
        user,
        memberships: [
          { apartment: { id: 'member-home', name: 'Member home' }, role: 'member' },
          { apartment: { id: 'admin-home', name: 'Admin home', inviteCode: 'TESTCODE' }, role: 'admin' },
        ],
      },
      '/api/v1/apartments/admin-home/members': {
        items: [{ user, role: 'admin', joinedAt: '2026-01-01T00:00:00Z' }],
      },
      '/api/v1/apartments/admin-home/electricity?limit=1': { current: { status: 'online' } },
      '/api/v1/apartments/admin-home/tasks?status=pending': { items: [] },
      '/api/v1/apartments/admin-home/expenses/balances': { items: [] },
    };
    const fetch = vi.fn((path: string) => {
      const data = routes[path as keyof typeof routes];
      return Promise.resolve(new Response(JSON.stringify(data), { status: data ? 200 : 404 }));
    });
    // Exercise the served script with a minimal DOM and fixed API responses.
    const listeners = new Map<string, (event: { preventDefault: () => void }) => void>();
    const element = (id = '') => ({
      hidden: true,
      textContent: '',
      value: '',
      parentElement: { hidden: true },
      addEventListener: (event: string, listener: (event: { preventDefault: () => void }) => void) => {
        listeners.set(id + ':' + event, listener);
      },
      querySelector: () => ({ disabled: true }),
      replaceChildren: () => {},
      reset: () => {},
      insertCell: () => ({ textContent: '' }),
    });
    const elements = new Map<string, ReturnType<typeof element>>();
    function getElementById(id: string) {
      if (!elements.has(id)) elements.set(id, element(id));
      return elements.get(id);
    }
    runInNewContext(script.text, {
      document: { getElementById, createElement: element },
      fetch,
      AbortSignal,
      Option: class {},
      FormData: class {
        get(field: string) { return field === 'email' ? 'admin@example.com' : 'test-password'; }
      },
    });
    const submit = listeners.get('sign-in:submit');
    expect(submit).toBeDefined();
    submit?.({ preventDefault: () => {} });
    await vi.waitFor(() => expect(getElementById('dashboard')?.hidden).toBe(false));
    expect(getElementById('household-name')?.textContent).toBe('Admin home');
    expect(getElementById('empty')?.hidden).toBe(true);
    expect(fetch.mock.calls.map(([path]) => path)).toEqual(Object.keys(routes));
  });
});
