import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, webcrypto } from 'node:crypto';
import { createAppointmentHandler } from './handler.mjs';

const ID = 'a1b2c3d4-e5f6-4789-8abc-def012345678';
const ORIGIN = 'https://dailyworkflows.ai';
const DATABASE = 'https://project.supabase.co/rest/v1/';
const INPUT = {
  requestId: ID, dealershipName: 'Example Motors', phone: '+1 (843) 555-0100',
  email: 'owner@example.invalid', website: '',
};
const ENV = {
  SUPABASE_URL: 'https://project.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'fixture-service-role',
  WFA_SUPPORT_RESEND_API_KEY: 'fixture-mail-key',
};
const json = (body, status = 200) => new Response(JSON.stringify(body),
  { status, headers: { 'content-type': 'application/json' } });

function fixture(options = {}) {
  const calls = [], logs = [];
  let saved = null, sent = options.alreadySent === true, patchFailures = options.patchFailures ?? 0;
  const handler = createAppointmentHandler({
    env: { ...ENV, ...options.env }, cryptoImpl: webcrypto,
    now: () => new Date('2026-12-14T23:00:00.000Z'), log: value => logs.push(value),
    fetchImpl: async (url, init) => {
      const body = JSON.parse(init.body);
      const entry = { url, method: init.method, headers: new Headers(init.headers), body };
      calls.push(entry);
      assert.equal(init.redirect, 'error');
      assert.ok(init.signal instanceof AbortSignal);
      if (url === DATABASE + 'rpc/submit_website_appointment') {
        if (options.rpcError) return json({ message: options.rpcError, detail: 'private database detail' }, 400);
        if (options.rpcStatus) return json({ message: 'private database detail' }, options.rpcStatus);
        if (options.badRpc) return json({ request_id: 'different', notification_sent: false });
        const payload = JSON.stringify([body.p_dealership_name, body.p_phone, body.p_email]);
        if (saved && saved.payload !== payload) return json({ message: 'request_conflict' }, 400);
        saved ??= { payload, body };
        return json({ request_id: body.p_request_id, notification_sent: sent });
      }
      if (url === 'https://api.resend.com/emails') {
        if (options.mailThrows) throw new Error('private provider error');
        if (options.mailStatus) return json({ message: 'private provider detail' }, options.mailStatus);
        if (options.missingMailId) return json({});
        return json({ id: 'fixture-email-id' });
      }
      assert.equal(url, DATABASE + 'website_appointment_requests?request_id=eq.' + ID
        + '&select=request_id,notification_sent_at,notification_id');
      assert.equal(init.method, 'PATCH');
      assert.equal(entry.headers.get('prefer'), 'return=representation');
      if (patchFailures-- > 0) return json({ message: 'private patch detail' }, 503);
      if (options.emptyPatch) return json([]);
      sent = true;
      return json([{ request_id: ID, ...body }]);
    },
  });
  const call = (values = {}, {
    origin = ORIGIN, method = 'POST', contentType = 'application/json', rawBody, headers = {},
  } = {}) => {
    const requestHeaders = new Headers({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1', ...headers });
    if (origin !== null) requestHeaders.set('origin', origin);
    if (contentType !== null) requestHeaders.set('content-type', contentType);
    return handler(new Request('https://project.supabase.co/functions/v1/website-appointment', {
      method, headers: requestHeaders,
      ...(['GET', 'HEAD', 'OPTIONS'].includes(method) ? {} : { body: rawBody ?? JSON.stringify({ ...INPUT, ...values }) }),
    }));
  };
  return { handler, call, calls, logs, saved: () => saved };
}

test('persists before fixed-recipient email, then confirms its saved receipt', async () => {
  const f = fixture();
  const result = await f.call();
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { ok: true });
  assert.equal(result.headers.get('access-control-allow-origin'), ORIGIN);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.equal(result.headers.get('vary'), 'Origin');
  assert.deepEqual(f.calls.map(call => call.method), ['POST', 'POST', 'PATCH']);
  const [database, email, receipt] = f.calls;
  assert.equal(database.headers.get('apikey'), ENV.SUPABASE_SERVICE_ROLE_KEY);
  assert.equal(database.headers.get('authorization'), 'Bearer ' + ENV.SUPABASE_SERVICE_ROLE_KEY);
  assert.equal(database.body.p_network_hash,
    createHmac('sha256', ENV.SUPABASE_SERVICE_ROLE_KEY).update('203.0.113.7').digest('hex'));
  assert.equal(JSON.stringify(database.body).includes('203.0.113.7'), false);
  assert.deepEqual(email.body.to, ['support@dailyworkflows.ai']);
  assert.equal(email.body.subject, '[Workflow AI] Appointment request');
  assert.equal(email.body.from, 'Workflow AI <alerts@dailyworkflows.ai>');
  assert.equal(email.body.reply_to, INPUT.email);
  assert.equal(email.headers.get('idempotency-key'), 'website-appointment-' + ID);
  for (const value of [INPUT.dealershipName, INPUT.phone, INPUT.email]) assert.ok(email.body.text.includes(value));
  assert.doesNotMatch(email.body.text, /fixture-service-role|fixture-mail-key|203\.0\.113\.7/);
  assert.deepEqual(receipt.body, { notification_sent_at: '2026-12-14T23:00:00.000Z', notification_id: 'fixture-email-id' });
  assert.deepEqual(f.logs, []);
});

test('already-notified replay succeeds without sending again, including without a mail key', async () => {
  const f = fixture();
  assert.equal((await f.call()).status, 200);
  assert.equal((await f.call()).status, 200);
  assert.equal(f.calls.filter(call => call.url === 'https://api.resend.com/emails').length, 1);
  const already = fixture({ alreadySent: true, env: { WFA_SUPPORT_RESEND_API_KEY: '', RESEND_API_KEY: '' } });
  assert.equal((await already.call()).status, 200);
  assert.equal(already.calls.length, 1);
});

test('send-success/receipt-failure retries use the same exact provider request and idempotency key', async () => {
  const f = fixture({ patchFailures: 1 });
  const accepted = await f.call();
  assert.equal(accepted.status, 202);
  assert.deepEqual(await accepted.json(), { ok: true });
  assert.equal((await f.call()).status, 200);
  const emails = f.calls.filter(call => call.url === 'https://api.resend.com/emails');
  assert.equal(emails.length, 2);
  assert.deepEqual(emails[0].body, emails[1].body);
  assert.equal(emails[0].headers.get('idempotency-key'), emails[1].headers.get('idempotency-key'));
  assert.deepEqual(f.logs, [{ event: 'website_appointment_failed', stage: 'notification_receipt', status: 503 }]);
});

test('only exact allowed origins can submit, and OPTIONS does not access storage or mail', async () => {
  for (const origin of [ORIGIN, 'https://www.dailyworkflows.ai']) {
    const f = fixture({ env: { SUPABASE_SERVICE_ROLE_KEY: '' } });
    const preflight = await f.call({}, { origin, method: 'OPTIONS' });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
    assert.match(preflight.headers.get('access-control-allow-headers'), /authorization.*apikey.*content-type/);
    assert.equal(f.calls.length, 0);
  }
  for (const origin of [null, 'null', 'http://dailyworkflows.ai', 'https://dailyworkflows.ai.evil.invalid']) {
    const f = fixture();
    const result = await f.call({}, { origin });
    assert.equal(result.status, 403);
    assert.equal(result.headers.get('access-control-allow-origin'), null);
    assert.equal(f.calls.length, 0);
  }
  const f = fixture();
  assert.equal((await f.call({}, { method: 'GET' })).status, 405);
  assert.equal((await f.call({}, { method: 'PUT' })).status, 405);
  assert.equal(f.calls.length, 0);
});

test('invalid fields, honeypots, email headers, and JSON are rejected before persistence', async () => {
  const invalid = [
    { requestId: 'invalid' }, { dealershipName: '' }, { dealershipName: 'x'.repeat(121) },
    { dealershipName: 'Dealer\nBcc: unwanted' }, { phone: '123456' }, { phone: '1'.repeat(21) },
    { phone: '1' + ' '.repeat(40) + '234567' }, { phone: 'call me at 8435550100' },
    { email: 'one@example.invalid,two@example.invalid' }, { email: 'one@example.invalid\nBcc: other' },
    { email: '.owner@example.invalid' }, { email: 'owner..name@example.invalid' }, { email: 'x'.repeat(255) },
    { email: null }, { website: 'https://spam.invalid' }, { website: ' ' }, { to: 'elsewhere@example.invalid' },
  ];
  for (const body of invalid) {
    const f = fixture();
    const result = await f.call(body);
    assert.equal(result.status, 400);
    assert.equal(result.headers.get('access-control-allow-origin'), ORIGIN);
    assert.equal(f.calls.length, 0);
  }
  for (const rawBody of ['[]', 'null', '{}', '{bad JSON']) {
    const f = fixture();
    assert.equal((await f.call({}, { rawBody })).status, 400);
    assert.equal(f.calls.length, 0);
  }
  const f = fixture();
  assert.equal((await f.call({}, { contentType: 'text/plain' })).status, 400);
  assert.equal((await f.call({}, { headers: { 'content-length': '8193' } })).status, 400);
  assert.equal(f.calls.length, 0);
});

test('formatted phones and extensions accept 7–20 digits total; uppercase UUIDs are canonicalized', async () => {
  for (const phone of ['5550100', '+44 (20) 1234-5678', '843-555-0100 x123', '(843) 555-0100 ext. 42', '1'.repeat(20)]) {
    const f = fixture();
    assert.equal((await f.call({ phone, requestId: ID.toUpperCase() })).status, 200);
    assert.equal(f.saved().body.p_phone, phone);
    assert.equal(f.saved().body.p_request_id, ID);
  }
  const f = fixture();
  assert.equal((await f.call({ phone: '1'.repeat(20) + ' x1' })).status, 400);
});

test('chunked oversized UTF-8 input is bounded before it reaches persistence', async () => {
  const f = fixture();
  const bytes = new TextEncoder().encode(JSON.stringify({ ...INPUT, dealershipName: '🚗'.repeat(2100) }));
  let cancelled = false;
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(bytes.slice(0, 4096));
      controller.enqueue(bytes.slice(4096, 8192));
      controller.enqueue(bytes.slice(8192));
    },
    cancel() { cancelled = true; },
  });
  const result = await f.handler(new Request('https://project.supabase.co/functions/v1/website-appointment', {
    method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body, duplex: 'half',
  }));
  assert.equal(result.status, 400);
  assert.equal(cancelled, true);
  assert.equal(f.calls.length, 0);
});

test('only confirmed persistence accepts a request; optional email failures keep it pending', async () => {
  for (const options of [
    { rpcStatus: 503 }, { badRpc: true }, { mailStatus: 403 }, { mailThrows: true },
    { missingMailId: true }, { emptyPatch: true },
    { env: { WFA_SUPPORT_RESEND_API_KEY: '', RESEND_API_KEY: '' } },
  ]) {
    const f = fixture(options);
    const result = await f.call();
    const persistenceFailed = Boolean(options.rpcStatus || options.badRpc);
    assert.equal(result.status, persistenceFailed ? 503 : 202);
    const output = await result.text();
    assert.doesNotMatch(output, /private|fixture|Example Motors|owner@example|203\.0\.113/);
    assert.equal(JSON.parse(output).ok, !persistenceFailed);
    if (persistenceFailed) assert.match(JSON.parse(output).message, /email support@dailyworkflows\.ai/);
    assert.deepEqual(Object.keys(f.logs[0]).sort(), ['event', 'stage', 'status']);
    if (persistenceFailed) assert.equal(f.calls.length, 1);
    else {
      assert.ok(f.saved(), 'the lead was persisted before attempting mail');
      if (!options.emptyPatch) assert.equal(f.calls.some(call => call.method === 'PATCH'), false);
    }
  }
});

test('rate and conflicting replay errors return friendly 429/409 without sending email', async () => {
  for (const [rpcError, status] of [['rate_limited', 429], ['request_conflict', 409]]) {
    const f = fixture({ rpcError });
    const result = await f.call();
    assert.equal(result.status, status);
    assert.equal(result.headers.get('access-control-allow-origin'), ORIGIN);
    assert.equal(f.calls.length, 1);
    const output = await result.text();
    assert.doesNotMatch(output, /private|rate_limited|request_conflict/);
    if (status === 429) assert.match(JSON.parse(output).message, /email support@dailyworkflows\.ai/);
  }
  const f = fixture();
  assert.equal((await f.call()).status, 200);
  assert.equal((await f.call({ phone: '8435550199' })).status, 409);
  assert.equal(f.calls.filter(call => call.url === 'https://api.resend.com/emails').length, 1);
});

test('legacy mail-key fallback, configured sender and fixed unknown-IP hashing work', async () => {
  const f = fixture({ env: {
    WFA_SUPPORT_RESEND_API_KEY: '', RESEND_API_KEY: 'fallback-key', ALERT_EMAIL_FROM: 'Workflow AI <team@example.invalid>',
  } });
  assert.equal((await f.call({}, { headers: { 'x-forwarded-for': 'not-an-ip' } })).status, 200);
  assert.equal(f.calls[0].body.p_network_hash,
    createHmac('sha256', ENV.SUPABASE_SERVICE_ROLE_KEY).update('unknown').digest('hex'));
  assert.equal(f.calls[1].headers.get('authorization'), 'Bearer fallback-key');
  assert.equal(f.calls[1].body.from, 'Workflow AI <team@example.invalid>');
});
