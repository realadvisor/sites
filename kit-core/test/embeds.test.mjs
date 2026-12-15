import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALLOWED_HOSTS, csp, securityHeaders } from '../lib/security.mjs';
import { checkPage, cspMatchesKit, isReviewsWidgetScript, isValuationFrame, isYouTubeFrame, offHosts } from '../tools/check-deploy.mjs';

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

test('isValuationFrame: the apex or one subdomain across RealAdvisor markets, https, any path or query', () => {
  assert.equal(isValuationFrame('https://valuation.realadvisor.ch/?language=fr'), true);
  assert.equal(isValuationFrame('https://valuation.realadvisor.ch'), true);
  assert.equal(isValuationFrame('https://valuation.realadvisor.ch/fr'), true);
  assert.equal(isValuationFrame('https://example.valuation.realadvisor.ch/?language=fr'), true);
  assert.equal(isValuationFrame('https://a.valuation.realadvisor.ch/'), true);
  assert.equal(isValuationFrame('https://agence.valuation.realadvisor.fr/appraise?language=fr'), true);
  assert.equal(isValuationFrame('https://inmo.valuation.realadvisor.es/appraise?language=es'), true);
  assert.equal(isValuationFrame('https://agenzia.valuation.realadvisor.it/appraise?language=it'), true);
  assert.equal(isValuationFrame('https://makler.valuation.realadvisor.de/appraise?language=de'), true);
  assert.equal(isValuationFrame('https://makler.valuation.realadvisor.at/appraise?language=de'), true);
  assert.equal(isValuationFrame('https://biuro.valuation.realadvisor.pl/appraise?language=pl'), true);
  assert.equal(isValuationFrame('https://imob.valuation.realadvisor.pt/appraise?language=pt'), true);
  assert.equal(isValuationFrame('https://immo.valuation.realadvisor.be/appraise?language=fr'), true);
  assert.equal(isValuationFrame('https://makelaar.valuation.realadvisor.nl/appraise?language=nl'), true);
  assert.equal(isValuationFrame('https://reality.valuation.realadvisor.cz/appraise?language=cs'), true);
  assert.equal(isValuationFrame('http://valuation.realadvisor.ch/'), false);
  assert.equal(isValuationFrame('http://example.valuation.realadvisor.ch/'), false);
  assert.equal(isValuationFrame('https://valuation.realadvisor.ch:8443/'), false);
  assert.equal(isValuationFrame('https://valuation.realadvisor.ch.evil.com/'), false);
  assert.equal(isValuationFrame('https://valuation.realadvisor.evil/'), false);
  assert.equal(isValuationFrame('https://evil.example/?x=https://valuation.realadvisor.ch'), false);
  assert.equal(isValuationFrame('https://a.b.valuation.realadvisor.ch/'), false);
  assert.equal(isValuationFrame('https://notvaluation.realadvisor.ch/'), false);
});

test('isYouTubeFrame: nocookie /embed/<11-char id> only', () => {
  assert.equal(isYouTubeFrame('https://www.youtube-nocookie.com/embed/hECNwHUeYWg'), true);
  assert.equal(isYouTubeFrame('https://www.youtube-nocookie.com/embed/hECNwHUeYWg?autoplay=1&rel=0'), true);
  assert.equal(isYouTubeFrame('https://www.youtube-nocookie.com/embed/hECNwHUeYWg/'), true);
  assert.equal(isYouTubeFrame('http://www.youtube-nocookie.com/embed/hECNwHUeYWg'), false);
  assert.equal(isYouTubeFrame('https://www.youtube.com/embed/hECNwHUeYWg'), false);
  assert.equal(isYouTubeFrame('https://youtube-nocookie.com/embed/hECNwHUeYWg'), false);
  assert.equal(isYouTubeFrame('https://youtu.be/hECNwHUeYWg'), false);
  assert.equal(isYouTubeFrame('https://www.youtube-nocookie.com/watch?v=hECNwHUeYWg'), false);
  assert.equal(isYouTubeFrame('https://www.youtube-nocookie.com/embed/videoseries?list=PL'), false);
  assert.equal(isYouTubeFrame('https://www.youtube-nocookie.com/embed/short'), false);
  assert.equal(isYouTubeFrame('https://www.youtube-nocookie.com/embed/hECNwHUeYWg/extra'), false);
  assert.equal(isYouTubeFrame('https://evil.youtube-nocookie.com/embed/hECNwHUeYWg'), false);
  assert.equal(isYouTubeFrame('https://www.youtube-nocookie.com.evil/embed/hECNwHUeYWg'), false);
});

test('isReviewsWidgetScript: the bundle path only', () => {
  assert.equal(isReviewsWidgetScript('https://cdn.realadvisor.com/reviews-widget-build/bundle.js'), true);
  assert.equal(isReviewsWidgetScript('https://cdn.realadvisor.com/transactions-widget-build/bundle.js'), false);
  assert.equal(isReviewsWidgetScript('https://cdn.realadvisor.com/reviews-widget-build'), false);
  assert.equal(isReviewsWidgetScript('http://cdn.realadvisor.com/reviews-widget-build/bundle.js'), false);
});

test('checkPage: allows the valuation iframe and refuses every other frame and widened CDN CSP', () => {
  const ok = problems('<iframe src="https://valuation.realadvisor.ch/?language=fr" title="Estimer"></iframe>');
  assert.deepEqual(ok, [], ok.join('\n'));
  const sub = problems('<iframe src="https://example.valuation.realadvisor.fr/appraise?language=fr" title="Estimer"></iframe>');
  assert.deepEqual(sub, [], sub.join('\n'));

  const other = problems('<iframe src="https://www.youtube.com/embed/hECNwHUeYWg"></iframe>');
  assert.ok(other.some((p) => p.startsWith('iframe:') && p.includes('no iframes')));

  const yt = problems('<iframe src="https://www.youtube-nocookie.com/embed/hECNwHUeYWg?rel=0" title="Formation"></iframe>');
  assert.deepEqual(yt, [], yt.join('\n'));

  const map = problems('<iframe src="https://maps.google.com/maps?q=1"></iframe>');
  assert.ok(map.some((p) => p.includes('use ListingsMap')));

  const embed = problems('<embed src="https://valuation.realadvisor.ch/">');
  assert.ok(embed.some((p) => p.startsWith('iframe:')));

  // Widening script-src from /reviews-widget-build/ to the whole CDN host must fail.
  const wideHeaders = headers();
  wideHeaders.set(
    'content-security-policy',
    wideHeaders.get('content-security-policy').replace('https://cdn.realadvisor.com/reviews-widget-build/', 'https://cdn.realadvisor.com'),
  );
  const wide = [];
  checkPage({ path: '/', headers: wideHeaders, html: '<html></html>', ...ctx }, (rule, message) => wide.push(`${rule}: ${message}`));
  assert.ok(wide.some((p) => p.startsWith('security-headers:') && p.includes('cdn.realadvisor.com')));
});

test('offHosts: the reviews widget script is allowed, the rest of the CDN is not', () => {
  const widget = 'https://cdn.realadvisor.com/reviews-widget-build/bundle.js';
  const other = 'https://cdn.realadvisor.com/transactions-widget-build/bundle.js';
  assert.deepEqual(offHosts([widget], ctx), []);
  assert.deepEqual(offHosts([other], ctx), ['https://cdn.realadvisor.com/transactions-widget-build/bundle.js']);
});

test('cspMatchesKit: accepts current and stricter legacy kit CSPs, rejects any widening', () => {
  const latest = csp(false);
  assert.equal(cspMatchesKit(latest, latest), true);

  // Legacy 0.5.4 CSP (before valuation/reviews/edge-api) and 0.5.3 CSP (before Unsplash too).
  const v054 = [
    "default-src 'self'",
    "img-src 'self' data: blob: https://img.realadvisor.ch https://images.unsplash.com https://lh3.googleusercontent.com https://tile.openstreetmap.org",
    "script-src 'self' https://www.googletagmanager.com https://challenges.cloudflare.com",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "connect-src 'self' https://www.google-analytics.com https://region1.google-analytics.com",
    "frame-src https://challenges.cloudflare.com",
    "media-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
  const v053 = v054.replace(' https://images.unsplash.com', '');
  assert.equal(cspMatchesKit(v054, latest), true);
  assert.equal(cspMatchesKit(v053, latest), true);

  // Widened host, unsafe-inline, dropped directive, bare CDN host, duplicate directive, or altered frame-ancestors fail.
  assert.equal(cspMatchesKit(latest.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'"), latest), false);
  assert.equal(cspMatchesKit(latest.replace('https://cdn.realadvisor.com/reviews-widget-build/', 'https://cdn.realadvisor.com'), latest), false);
  assert.equal(cspMatchesKit(latest.replace("object-src 'none'; ", ''), latest), false);
  assert.equal(cspMatchesKit(latest.replace("frame-ancestors 'none'", "frame-ancestors *"), latest), false);
  assert.equal(cspMatchesKit(`${latest}; script-src 'self'`, latest), false);
  assert.equal(cspMatchesKit(latest.replace("frame-src ", "frame-src https://evil.example "), latest), false);
});
