import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALLOWED_HOSTS, securityHeaders } from '../lib/security.mjs';
import { checkPage, isReviewsWidgetScript, isValuationFrame, offHosts } from '../tools/check-deploy.mjs';

const base = 'https://demo.realadvisor.app';
const ctx = {
  base,
  self: new Set([base]),
  allowed: new Set(Object.values(ALLOWED_HOSTS).flat()),
};

const headers = () => {
  const h = new Headers(securityHeaders(false));
  h.set('content-type', 'text/html; charset=utf-8');
  return h;
};

const problems = (html) => {
  const out = [];
  checkPage({ path: '/', headers: headers(), html, ...ctx }, (rule, message) => out.push(`${rule}: ${message}`));
  return out;
};

test('isValuationFrame: the apex or one subdomain, https, any path or query', () => {
  assert.equal(isValuationFrame('https://valuation.realadvisor.ch/?language=fr'), true);
  assert.equal(isValuationFrame('https://valuation.realadvisor.ch'), true);
  assert.equal(isValuationFrame('https://valuation.realadvisor.ch/fr'), true);
  assert.equal(isValuationFrame('https://example.valuation.realadvisor.ch/?language=fr'), true);
  assert.equal(isValuationFrame('https://a.valuation.realadvisor.ch/'), true);
  assert.equal(isValuationFrame('http://valuation.realadvisor.ch/'), false);
  assert.equal(isValuationFrame('http://example.valuation.realadvisor.ch/'), false);
  assert.equal(isValuationFrame('https://valuation.realadvisor.ch.evil.com/'), false);
  assert.equal(isValuationFrame('https://evil.example/?x=https://valuation.realadvisor.ch'), false);
  assert.equal(isValuationFrame('https://a.b.valuation.realadvisor.ch/'), false);
  assert.equal(isValuationFrame('https://notvaluation.realadvisor.ch/'), false);
});

test('isReviewsWidgetScript: the bundle path only', () => {
  assert.equal(isReviewsWidgetScript('https://cdn.realadvisor.com/reviews-widget-build/bundle.js'), true);
  assert.equal(isReviewsWidgetScript('https://cdn.realadvisor.com/transactions-widget-build/bundle.js'), false);
  assert.equal(isReviewsWidgetScript('https://cdn.realadvisor.com/reviews-widget-build'), false);
  assert.equal(isReviewsWidgetScript('http://cdn.realadvisor.com/reviews-widget-build/bundle.js'), false);
});

test('checkPage: allows the valuation iframe and refuses every other frame', () => {
  const ok = problems('<iframe src="https://valuation.realadvisor.ch/?language=fr" title="Estimer"></iframe>');
  assert.equal(ok.some((p) => p.startsWith('iframe:')), false, ok.join('\n'));
  const sub = problems('<iframe src="https://example.valuation.realadvisor.ch/" title="Estimer"></iframe>');
  assert.equal(sub.some((p) => p.startsWith('iframe:')), false, sub.join('\n'));

  const other = problems('<iframe src="https://www.youtube.com/embed/x"></iframe>');
  assert.ok(other.some((p) => p.startsWith('iframe:') && p.includes('no iframes')));

  const map = problems('<iframe src="https://maps.google.com/maps?q=1"></iframe>');
  assert.ok(map.some((p) => p.includes('use ListingsMap')));

  const embed = problems('<embed src="https://valuation.realadvisor.ch/">');
  assert.ok(embed.some((p) => p.startsWith('iframe:')));
});

test('offHosts: the reviews widget script is allowed, the rest of the CDN is not', () => {
  const widget = 'https://cdn.realadvisor.com/reviews-widget-build/bundle.js';
  const other = 'https://cdn.realadvisor.com/transactions-widget-build/bundle.js';
  assert.deepEqual(offHosts([widget], ctx), []);
  assert.deepEqual(offHosts([other], ctx), ['https://cdn.realadvisor.com/transactions-widget-build/bundle.js']);
});
