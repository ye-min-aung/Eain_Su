import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { createApp } from '../src/app.js';

const app = createApp();

describe('household admin portal', () => {
  it('serves the sign-in page and its same-origin assets with the content security policy', async () => {
    await request(app).get('/admin').expect(301).expect('Location', '/admin/');
    const page = await request(app).get('/admin/').expect(200).expect('Content-Type', /text\/html/);
    expect(page.headers['content-security-policy']).toContain("script-src 'self'");
    expect(page.text).toContain('Household admin');
    expect(page.text).toContain('src="/admin/portal.js"');
    await request(app).get('/admin/portal.js').expect(200).expect('Content-Type', /javascript/);
    await request(app).get('/admin/portal.css').expect(200).expect('Content-Type', /text\/css/);
  });

  it('keeps household data and admin actions authenticated', async () => {
    await request(app).get('/api/v1/apartments').expect(401);
    await request(app).post('/api/v1/apartments/example/invite-code/rotate').expect(401);
  });
});
