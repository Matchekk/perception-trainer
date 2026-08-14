/* global URL, Response, Request */

import { describe, expect, it } from 'vitest';
import worker from './index.js';

const env = {
  ASSETS: {
    async fetch(request) {
      const { pathname } = new URL(request.url);
      if (pathname === '/' || pathname === '/index.html') {
        return new Response('<meta property="og:image" content="__SITE_ORIGIN__/og-perception.png">', {
          headers: { 'content-type': 'text/html; charset=utf-8' }
        });
      }
      return new Response('missing', { status: 404 });
    }
  }
};

describe('Sites worker', () => {
  it('injects an absolute social image URL from the incoming host', async () => {
    const response = await worker.fetch(new Request('https://trainer.example/'), env);
    await expect(response.text()).resolves.toContain('https://trainer.example/og-perception.png');
  });

  it('serves the SPA shell for HTML deep links', async () => {
    const request = new Request('https://trainer.example/training', {
      headers: { accept: 'text/html' }
    });
    const response = await worker.fetch(request, env);
    expect(response.status).toBe(200);
    await expect(response.text()).resolves.toContain('https://trainer.example/og-perception.png');
  });

  it('keeps missing non-HTML assets as 404 responses', async () => {
    const response = await worker.fetch(new Request('https://trainer.example/missing.png'), env);
    expect(response.status).toBe(404);
  });
});
