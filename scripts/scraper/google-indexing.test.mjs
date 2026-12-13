// Unit tests for google-indexing-lib.mjs. No network: a throwaway RSA key is
// generated per run.   node --test scripts/scraper/google-indexing.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createVerify } from 'node:crypto';
import {
  INDEXING_SCOPE,
  PUBLISH_URL,
  TOKEN_URL,
  applySent,
  applySilent,
  countQuota,
  createJwt,
  emptyState,
  jobHash,
  parseServiceAccount,
  planNotifications,
  publishRequest,
  tokenRequest,
} from './google-indexing-lib.mjs';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
const account = { clientEmail: 'indexer@demo.iam.gserviceaccount.com', privateKey: pem, privateKeyId: 'kid123' };
const decode = (part) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));

test('JWT has RS256 header, Indexing scope claims and a valid signature', () => {
  const jwt = createJwt(account, 1_700_000_000);
  const [h, c, s] = jwt.split('.');
  assert.deepEqual(decode(h), { alg: 'RS256', typ: 'JWT', kid: 'kid123' });
  assert.deepEqual(decode(c), {
    iss: account.clientEmail,
    scope: INDEXING_SCOPE,
    aud: TOKEN_URL,
    iat: 1_700_000_000,
    exp: 1_700_003_600,
  });
  assert.ok(!/[=+/]/.test(jwt), 'base64url without padding');
  const ok = createVerify('RSA-SHA256').update(`${h}.${c}`).verify(publicKey, Buffer.from(s, 'base64url'));
  assert.ok(ok, 'signature verifies with the public key');
});

test('service-account key parsing', () => {
  const json = JSON.stringify({ type: 'service_account', client_email: 'a@b', private_key: pem, private_key_id: 'k' });
  assert.equal(parseServiceAccount(json).clientEmail, 'a@b');
  assert.throws(() => parseServiceAccount('{nope'), /not valid JSON/);
  assert.throws(() => parseServiceAccount('{"type":"user"}'), /service-account key/);
});

test('token and publish requests', () => {
  const t = tokenRequest('a.b.c');
  assert.equal(t.url, 'https://oauth2.googleapis.com/token');
  assert.equal(t.init.method, 'POST');
  assert.equal(t.init.headers['Content-Type'], 'application/x-www-form-urlencoded');
  assert.equal(t.init.body, 'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=a.b.c');

  const p = publishRequest('https://hirestack.vinaycode.com/jobs/x-1', 'URL_UPDATED', 'tok');
  assert.equal(p.url, PUBLISH_URL);
  assert.equal(p.url, 'https://indexing.googleapis.com/v3/urlNotifications:publish');
  assert.equal(p.init.headers.Authorization, 'Bearer tok');
  assert.deepEqual(JSON.parse(p.init.body), { url: 'https://hirestack.vinaycode.com/jobs/x-1', type: 'URL_UPDATED' });
  assert.throws(() => publishRequest('u', 'URL_REMOVED', 't'));
});

const NOW = new Date('2026-12-13T06:00:00Z');
const job = (id, hoursAgo, extra = {}) => ({
  id,
  title: `Engineer ${id}`,
  location: 'Bengaluru',
  job_type: 'Full-time',
  experience_level: 'Mid',
  posted_date: null,
  description: 'd',
  created_at: new Date(NOW.getTime() - hoursAgo * 3600000).toISOString(),
  ...extra,
});
const SITE = 'https://hirestack.vinaycode.com';

test('first run: fresh jobs newest first, old jobs recorded silently', () => {
  const plan = planNotifications({
    state: emptyState(),
    activeJobs: [job('a', 10), job('b', 1), job('old', 24 * 30)],
    siteUrl: SITE,
    now: NOW,
  });
  assert.deepEqual(plan.send.map((i) => i.id), ['b', 'a']);
  assert.deepEqual(plan.silentlyKnow.map((i) => i.id), ['old']);
  assert.equal(plan.send[0].url, `${SITE}/jobs/b`);
  assert.equal(plan.send[0].type, 'URL_UPDATED');
});

test('deletions first, then new, then changed; quota respected and shared across runs', () => {
  const state = emptyState();
  state.known = { gone: 'h', kept: jobHash(job('kept', 50)), edited: 'stale-hash', quiet: 'h' };
  state.notified = { gone: '2026-12-01T00:00:00Z', kept: '2026-12-01T00:00:00Z' };
  state.quota = { day: '2026-12-13', used: 197 };
  const activeJobs = [job('kept', 50), job('edited', 60), job('new1', 2), job('new2', 3)];
  const plan = planNotifications({ state, activeJobs, siteUrl: SITE, now: NOW, dailyQuota: 200 });
  assert.equal(plan.budget, 3);
  assert.deepEqual(
    plan.send.map((i) => `${i.type}:${i.id}`),
    ['URL_DELETED:gone', 'URL_UPDATED:new1', 'URL_UPDATED:new2']
  );
  assert.equal(plan.deferred, 1); // "edited" waits for the next run
  assert.deepEqual(plan.silentlyForget, ['quiet']); // removed but never notified: no request

  // Yesterday's usage doesn't count today.
  state.quota = { day: '2026-12-12', used: 200 };
  assert.equal(planNotifications({ state, activeJobs, siteUrl: SITE, now: NOW }).budget, 200);
});

test('applying results: nothing is re-sent on the next run', () => {
  const state = emptyState();
  const activeJobs = [job('a', 1), job('b', 2)];
  const plan = planNotifications({ state, activeJobs, siteUrl: SITE, now: NOW });
  applySilent(state, plan);
  for (const item of plan.send) {
    applySent(state, item, NOW);
    countQuota(state, plan.today);
  }
  assert.equal(state.quota.used, 2);
  const again = planNotifications({ state, activeJobs, siteUrl: SITE, now: NOW });
  assert.equal(again.send.length, 0);

  // Job "a" is removed: exactly one URL_DELETED, then it's forgotten.
  const later = planNotifications({ state, activeJobs: [job('b', 2)], siteUrl: SITE, now: NOW });
  assert.deepEqual(later.send.map((i) => `${i.type}:${i.id}`), ['URL_DELETED:a']);
  applySent(state, later.send[0], NOW);
  assert.equal(planNotifications({ state, activeJobs: [job('b', 2)], siteUrl: SITE, now: NOW }).send.length, 0);
});

test('a content change triggers URL_UPDATED again', () => {
  const state = emptyState();
  const first = planNotifications({ state, activeJobs: [job('a', 1)], siteUrl: SITE, now: NOW });
  applySent(state, first.send[0], NOW);
  const plan = planNotifications({ state, activeJobs: [job('a', 1, { title: 'Senior Engineer a' })], siteUrl: SITE, now: NOW });
  assert.deepEqual(plan.send.map((i) => `${i.type}:${i.id}`), ['URL_UPDATED:a']);
  assert.equal(plan.counts.changed, 1);
});

test('ids the job page cannot serve (e.g. containing "/") are never announced', () => {
  const plan = planNotifications({
    state: emptyState(),
    activeJobs: [job('visa-/job/IN/Engineer_REF1', 1), job('ok-1', 2)],
    siteUrl: SITE,
    now: NOW,
  });
  assert.deepEqual(plan.send.map((i) => i.id), ['ok-1']);
  assert.equal(plan.silentlyKnow.length, 0);
});
