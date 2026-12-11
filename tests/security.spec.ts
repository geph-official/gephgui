import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { buildSync } from 'esbuild';

const root = resolve(import.meta.dirname, '..');
const android = resolve(root, '..');
const sanitizer = buildSync({ entryPoints: [resolve(root, 'src/lib/safe-html.ts')], bundle: true, write: false, format: 'iife', globalName: 'safe', platform: 'browser' }).outputFiles[0].text;

test('dynamic HTML removes executable content and preserves basic links', async ({ page }) => {
  await page.addScriptTag({ content: sanitizer });
  const html = await page.evaluate(() => (window as any).safe.safeHtml(`<p>Hello <b>world</b><a href="https://geph.io">link</a></p><script>alert(1)</script><iframe srcdoc="<script>alert(1)</script>"></iframe><img src=x onerror=alert(1)><a href="javascript:alert(1)">bad</a><svg onload=alert(1)></svg><form action="https://evil.test"><input></form>`));
  expect(html).toContain('<b>world</b>');
  expect(html).toContain('href="https://geph.io"');
  expect(html).not.toMatch(/script|iframe|srcdoc|onerror|onload|<svg|<form|<input|javascript:/i);
});

test('packaged legacy UI and native RPC work under the Android CSP', async ({ page }) => {
  const violations: string[] = [];
  await page.addInitScript(() => {
    (window as any).Android = {
      jsVersion: () => 'security-test', jsHasPlay: () => 'false',
      callRpc: (verb: string, args: string, id: string) => setTimeout(() => {
        let result: any = null;
        if (verb === 'get_lan_addresses') result = ['192.0.2.1'];
        if (verb === 'daemon_rpc') {
          const method = JSON.parse(JSON.parse(args)[0]).method;
          const values: Record<string, any> = { conn_info: {state: 'Disconnected'}, latest_news: [], get_free_voucher: null, public_ip: null, get_exits: [], price_points: [], basic_price_points: [], payment_methods: [] };
          result = {jsonrpc: '2.0', id: 1, result: values[method] ?? null};
        }
        (window as any).__nativeReply(id, true, JSON.stringify(result));
      }, 1)
    };
  });
  page.on('console', msg => { if (/Content Security Policy|unsafe-eval|Refused to/.test(msg.text())) violations.push(msg.text()); });
  await page.route('**/*', async route => {
    const u = new URL(route.request().url());
    if (u.origin !== 'https://appassets.androidplatform.net') return route.abort();
    const file = u.pathname === '/init.js' ? resolve(android, 'app/src/main/assets/init.js') : resolve(root, 'dist', '.' + u.pathname.replace(/^\/htmlbuild/, ''));
    let body: Buffer | string;
    try { body = readFileSync(file); } catch { return route.fulfill({status: 403, body: ''}); }
    if (u.pathname === '/htmlbuild/index.html') {
      body = body.toString().replace('<head>', '<head><script src="/init.js"></script>');
      const hashes = [...body.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]).filter(s => s.trim()).map(s => `'sha256-${createHash('sha256').update(s).digest('base64')}'`).join(' ');
      const kotlin = readFileSync(resolve(android, 'app/src/main/java/io/geph/android/WebSecurity.kt'), 'utf8');
      const policy = kotlin.match(/return "(default-src[^\n]+)"/)![1].replace('$hashes', hashes);
      return route.fulfill({body, contentType:'text/html', headers:{'Content-Security-Policy':policy}});
    }
    return route.fulfill({body, contentType: file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'application/octet-stream'});
  });
  await page.goto('https://appassets.androidplatform.net/htmlbuild/index.html');
  await expect(page.locator('#app')).not.toBeEmpty();
  expect(await page.evaluate(() => (window as any).NATIVE_GATE.get_native_info())).toMatchObject({version: 'security-test'});
  expect(await page.evaluate(() => (window as any).NATIVE_GATE.get_lan_addresses())).toEqual(['192.0.2.1']);
  expect(violations).toEqual([]);
  // CSP must prevent frames even when a future DOM insertion bypasses sanitization.
  await page.evaluate(() => { const f = document.createElement('iframe'); f.srcdoc = '<script>parent.frameExecuted=true</script>'; document.body.append(f); });
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => (window as any).frameExecuted)).toBeUndefined();
});
