import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, webcrypto } from 'node:crypto';
import { createFreeAuditHandler } from './handler.mjs';

const ID = 'a1b2c3d4-e5f6-4789-8abc-def012345678';
const ORIGIN = 'https://dailyworkflows.ai';
const DATABASE = 'https://project.supabase.co/rest/v1/';
const INPUT = {
  requestId: ID, dealerWebsite: 'https://dealer.example.com/', dealershipLocation: 'Charleston, SC',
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
  const sent = { notification: options.notificationSent === true, confirmation: options.confirmationSent === true };
  const mailFailures = { ...options.mailFailures }, receiptFailures = { ...options.receiptFailures };
  const providerAccepted = new Map();
  const valueFor = (value, kind) => value && typeof value === 'object' ? value[kind] : value;
  let saved = null;
  const handler = createFreeAuditHandler({
    env: { ...ENV, ...options.env }, cryptoImpl: webcrypto,
    now: () => new Date('2026-12-14T23:00:00.000Z'), log: value => logs.push(value),
    fetchImpl: async (url, init) => {
      const body = JSON.parse(init.body);
      const entry = { url, method: init.method, headers: new Headers(init.headers), body };
      calls.push(entry);
      assert.equal(init.redirect, 'error');
      assert.ok(init.signal instanceof AbortSignal);
      if (url === DATABASE + 'rpc/submit_website_free_audit') {
        if (options.rpcError) return json({ message: options.rpcError, detail: 'private database detail' }, 400);
        if (options.rpcStatus) return json({ message: 'private database detail' }, options.rpcStatus);
        if (options.badRpc) return json({ request_id: 'different', notification_sent: false,
          confirmation_sent: false });
        const payload = JSON.stringify([body.p_dealer_website, body.p_dealership_location, body.p_email]);
        if (saved && saved.payload !== payload) return json({ message: 'request_conflict' }, 400);
        saved ??= { payload, body };
        return json({ request_id: body.p_request_id, notification_sent: sent.notification,
          confirmation_sent: sent.confirmation,
          ...options.rpcFlags });
      }
      if (url === 'https://api.resend.com/emails') {
        assert.ok(saved, 'a provider request must follow confirmed persistence');
        const key = entry.headers.get('idempotency-key');
        const kind = key.startsWith('website-free-audit-confirmation-') ? 'confirmation' : 'notification';
        entry.kind = kind;
        if (valueFor(options.mailThrows, kind)) throw new Error('private provider error');
        if (mailFailures[kind] > 0) { mailFailures[kind]--; return json({ message: 'private provider detail' }, 503); }
        if (valueFor(options.mailStatus, kind)) return json({ message: 'private provider detail' }, valueFor(options.mailStatus, kind));
        if (valueFor(options.missingMailId, kind)) return json({});
        const prior = providerAccepted.get(key), payload = JSON.stringify(body);
        if (prior && prior.payload !== payload) return json({ name: 'invalid_idempotent_request' }, 409);
        const accepted = prior ?? { payload, id: 'fixture-' + kind + '-email-id' };
        providerAccepted.set(key, accepted);
        return json({ id: accepted.id });
      }
      const kind = Object.hasOwn(body, 'notification_sent_at') ? 'notification' : 'confirmation';
      entry.kind = kind;
      assert.equal(url, DATABASE + 'website_free_audit_requests?request_id=eq.' + ID
        + '&select=request_id,' + kind + '_sent_at,' + kind + '_id');
      assert.equal(init.method, 'PATCH');
      assert.equal(entry.headers.get('prefer'), 'return=representation');
      if (receiptFailures[kind] > 0) { receiptFailures[kind]--; return json({ message: 'private patch detail' }, 503); }
      if (valueFor(options.emptyPatch, kind)) return json([]);
      sent[kind] = true;
      return json([{ request_id: ID, ...body }]);
    },
  });
  const call = (values = {}, {
    origin = ORIGIN, method = 'POST', contentType = 'application/json', rawBody, headers = {},
  } = {}) => {
    const requestHeaders = new Headers({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1', ...headers });
    if (origin !== null) requestHeaders.set('origin', origin);
    if (contentType !== null) requestHeaders.set('content-type', contentType);
    return handler(new Request('https://project.supabase.co/functions/v1/website-free-audit', {
      method, headers: requestHeaders,
      ...(['GET', 'HEAD', 'OPTIONS'].includes(method) ? {} : { body: rawBody ?? JSON.stringify({ ...INPUT, ...values }) }),
    }));
  };
  return { handler, call, calls, logs, providerAccepted, saved: () => saved, receipts: () => ({ ...sent }) };
}

const mailCalls = (f, kind) => f.calls.filter(call => call.url === 'https://api.resend.com/emails' && (!kind || call.kind === kind));
const receiptCalls = (f, kind) => f.calls.filter(call => call.method === 'PATCH' && (!kind || call.kind === kind));

test('persists before both emails and independently confirms their saved receipts', async () => {
  const f = fixture();
  const result = await f.call();
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { ok: true });
  assert.equal(result.headers.get('access-control-allow-origin'), ORIGIN);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.equal(result.headers.get('vary'), 'Origin');
  assert.equal(f.calls.length, 5);
  const database = f.calls[0], email = mailCalls(f, 'notification')[0], receipt = receiptCalls(f, 'notification')[0];
  assert.equal(database.headers.get('apikey'), ENV.SUPABASE_SERVICE_ROLE_KEY);
  assert.equal(database.headers.get('authorization'), 'Bearer ' + ENV.SUPABASE_SERVICE_ROLE_KEY);
  assert.equal(database.body.p_network_hash,
    createHmac('sha256', ENV.SUPABASE_SERVICE_ROLE_KEY).update('203.0.113.7').digest('hex'));
  assert.equal(JSON.stringify(database.body).includes('203.0.113.7'), false);
  assert.deepEqual(email.body.to, ['support@dailyworkflows.ai']);
  assert.equal(email.body.subject, '[WorkflowAI] Free dealership audit request');
  assert.equal(email.body.from, 'Workflow AI <alerts@dailyworkflows.ai>');
  assert.equal(email.body.reply_to, INPUT.email);
  assert.equal(email.headers.get('idempotency-key'), 'website-free-audit-notification-' + ID);
  for (const value of [INPUT.dealerWebsite, INPUT.dealershipLocation, INPUT.email]) assert.ok(email.body.text.includes(value));
  assert.doesNotMatch(email.body.text, /fixture-service-role|fixture-mail-key|203\.0\.113\.7/);
  assert.deepEqual(receipt.body, { notification_sent_at: '2026-12-14T23:00:00.000Z', notification_id: 'fixture-notification-email-id' });
  const confirmation = mailCalls(f, 'confirmation')[0], confirmationReceipt = receiptCalls(f, 'confirmation')[0];
  assert.deepEqual(confirmation.body.to, [INPUT.email]);
  assert.equal(confirmation.body.reply_to, 'support@dailyworkflows.ai');
  assert.equal(confirmation.headers.get('idempotency-key'), 'website-free-audit-confirmation-' + ID);
  assert.notEqual(confirmation.headers.get('idempotency-key'), email.headers.get('idempotency-key'));
  assert.deepEqual(confirmationReceipt.body, { confirmation_sent_at: '2026-12-14T23:00:00.000Z', confirmation_id: 'fixture-confirmation-email-id' });
  for (const kind of ['notification', 'confirmation']) {
    assert.ok(f.calls.indexOf(mailCalls(f, kind)[0]) > 0);
    assert.ok(f.calls.indexOf(receiptCalls(f, kind)[0]) > f.calls.indexOf(mailCalls(f, kind)[0]));
  }
  assert.deepEqual(f.receipts(), { notification: true, confirmation: true });
  assert.equal(f.providerAccepted.size, 2);
  assert.deepEqual(f.logs, []);
});

test('fully recorded replay succeeds without sending again, including without a mail key', async () => {
  const f = fixture();
  assert.equal((await f.call()).status, 200);
  assert.equal((await f.call()).status, 200);
  assert.equal(mailCalls(f).length, 2);
  assert.equal(f.providerAccepted.size, 2);
  const already = fixture({ notificationSent: true, confirmationSent: true,
    env: { WFA_SUPPORT_RESEND_API_KEY: '', RESEND_API_KEY: '' } });
  assert.equal((await already.call()).status, 200);
  assert.equal(already.calls.length, 1);
});

for (const failedKind of ['notification', 'confirmation']) {
  const otherKind = failedKind === 'notification' ? 'confirmation' : 'notification';
  test(failedKind + ' failure does not block the other email; retry skips its recorded receipt', async () => {
    const f = fixture({ mailFailures: { [failedKind]: 1 } });
    const accepted = await f.call();
    assert.equal(accepted.status, 202);
    assert.deepEqual(await accepted.json(), { ok: true });
    assert.deepEqual(f.receipts(), { [failedKind]: false, [otherKind]: true });
    assert.equal(mailCalls(f, otherKind).length, 1);
    assert.equal(receiptCalls(f, failedKind).length, 0);
    assert.equal((await f.call()).status, 200);
    assert.equal(mailCalls(f, failedKind).length, 2);
    assert.equal(mailCalls(f, otherKind).length, 1);
    assert.equal(f.providerAccepted.size, 2);
    assert.deepEqual(f.receipts(), { notification: true, confirmation: true });
    assert.deepEqual(f.logs, [{ event: 'website_free_audit_failed', stage: failedKind, status: 503 }]);
    assert.equal((await f.call()).status, 200);
    assert.equal(mailCalls(f).length, 3);
  });
  test(failedKind + ' receipt failure retries the exact provider payload/key without another accepted email', async () => {
    const f = fixture({ receiptFailures: { [failedKind]: 1 } });
    const accepted = await f.call();
    assert.equal(accepted.status, 202);
    assert.deepEqual(await accepted.json(), { ok: true });
    assert.deepEqual(f.receipts(), { [failedKind]: false, [otherKind]: true });
    assert.equal((await f.call()).status, 200);
    const emails = mailCalls(f, failedKind);
    assert.equal(emails.length, 2);
    assert.deepEqual(emails[0].body, emails[1].body);
    assert.equal(emails[0].headers.get('idempotency-key'), emails[1].headers.get('idempotency-key'));
    assert.equal(mailCalls(f, otherKind).length, 1);
    assert.equal(f.providerAccepted.size, 2);
    assert.deepEqual(f.receipts(), { notification: true, confirmation: true });
    assert.deepEqual(f.logs, [{ event: 'website_free_audit_failed', stage: failedKind + '_receipt', status: 503 }]);
  });
}

test('customer mail uses a canonical recipient, private fixed acknowledgment and support reply-to without granting access', async () => {
  const values = { dealerWebsite: 'https://private-dealer.example.com/', dealershipLocation: 'Private City, SC', email: 'Owner@Example.Invalid' };
  const f = fixture();
  assert.equal((await f.call(values)).status, 200);
  const mail = mailCalls(f, 'confirmation')[0];
  assert.deepEqual(mail.body.to, ['owner@example.invalid']);
  assert.equal(mail.body.from, 'Workflow AI <alerts@dailyworkflows.ai>');
  assert.equal(mail.body.reply_to, 'support@dailyworkflows.ai');
  assert.equal(mail.body.subject, 'We received your free audit request | Workflow AI');
  assert.match(mail.body.text, /request has been saved/);
  assert.match(mail.body.text, /read-only review of your public inventory website/);
  assert.match(mail.body.text, /Facebook listings will be separately arranged with your permission/);
  assert.match(mail.body.text, /does not make a purchase or guarantee any particular outcome/);
  assert.doesNotMatch(mail.body.subject, /appointment (?:is )?(?:booked|confirmed|scheduled)/i);
  for (const value of [...Object.values(values), values.email.toLowerCase(), ENV.SUPABASE_SERVICE_ROLE_KEY, ENV.WFA_SUPPORT_RESEND_API_KEY]) {
    assert.equal(mail.body.text.includes(value), false);
  }
  const different = fixture();
  assert.equal((await different.call({ dealerWebsite: 'https://other.example.com/', dealershipLocation: 'Another City', email: 'different@example.invalid' })).status, 200);
  assert.equal(mailCalls(different, 'confirmation')[0].body.text, mail.body.text);
  assert.equal(mailCalls(different, 'confirmation')[0].body.subject, mail.body.subject);
});

test('incompatible receipt flags never become confirmed persistence or email permission', async () => {
  for (const rpcFlags of [{ notification_sent: 'yes' }, { confirmation_sent: undefined }, { confirmation_sent: 'no' }]) {
    const f = fixture({ rpcFlags });
    const result = await f.call();
    assert.equal(result.status, 503);
    assert.deepEqual((await result.json()).ok, false);
    assert.equal(f.calls.length, 1);
    assert.equal(mailCalls(f).length, 0);
  }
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
    { requestId: 'invalid' }, { dealershipLocation: '' }, { dealershipLocation: 'x'.repeat(121) },
    { dealershipLocation: 'City\nBcc: unwanted' }, { dealershipLocation: 'City\u2028Country' },
    { dealerWebsite: '' }, { dealerWebsite: null },
    { email: 'one@example.invalid,two@example.invalid' }, { email: 'one@example.invalid\nBcc: other' },
    { email: '.owner@example.invalid' }, { email: 'owner..name@example.invalid' }, { email: 'x'.repeat(255) },
    { email: null }, { website: 'https://spam.invalid' }, { website: ' ' }, { to: 'elsewhere@example.invalid' },
    { phone: '5550100' }, { dealershipName: 'unrequested extra field' },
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

test('public HTTP(S) URLs and emails are canonicalized before persistence and retries', async () => {
  const f = fixture({ receiptFailures: { notification: 1 } });
  const first = await f.call({ dealerWebsite: ' HTTPS://Dealer.Example.com:443/stock/../inventory#cars ', dealershipLocation: ' Charleston, SC ', email: 'Owner@Example.Invalid', requestId: ID.toUpperCase() });
  assert.equal(first.status, 202);
  assert.equal(f.saved().body.p_dealer_website, 'https://dealer.example.com/inventory');
  assert.equal(f.saved().body.p_dealership_location, INPUT.dealershipLocation);
  assert.equal(f.saved().body.p_email, INPUT.email);
  assert.equal(f.saved().body.p_request_id, ID);
  assert.equal((await f.call({ dealerWebsite: 'https://dealer.example.com/inventory' })).status, 200);
  const emails = mailCalls(f, 'notification');
  assert.deepEqual(emails[0].body, emails[1].body);
  assert.equal(f.providerAccepted.size, 2);
  for (const [url, canonical] of [
    ['http://dealer.example.com:80', 'http://dealer.example.com/'],
    ['https://8.8.8.8/', 'https://8.8.8.8/'],
    ['https://[2606:4700:4700::1111]/', 'https://[2606:4700:4700::1111]/'],
    ['https://dealer.example.com.:8443/inventory?q=car#section', 'https://dealer.example.com:8443/inventory?q=car'],
  ]) {
    const valid = fixture();
    assert.equal((await valid.call({ dealerWebsite: url })).status, 200);
    assert.equal(valid.saved().body.p_dealer_website, canonical);
  }
});

test('credentials, non-HTTP schemes, local and private hosts, reserved IPs and unsafe URL text are rejected without fetching', async () => {
  const urls = [
    'javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'file:///inventory', 'ftp://dealer.example.com/',
    'https://user:password@dealer.example.com/', 'https://dealer.example.com/\\localhost',
    'http://localhost/', 'http://dealer.localhost/', 'http://dealer.local/', 'http://dealer.internal/',
    'http://dealer.home.arpa/', 'http://dealer.lan/', 'http://dealer.test/', 'http://dealer.invalid/',
    'http://dealer.example/', 'http://dealer.onion/', 'https://singlelabel/',
    ...['0.0.0.0', '10.0.0.1', '100.64.0.1', '100.127.255.254', '127.0.0.1', '169.254.169.254',
      '172.16.0.1', '172.31.255.254', '192.168.0.1', '192.0.0.1', '192.0.2.1', '192.88.99.1',
      '198.18.0.1', '198.19.0.1', '198.51.100.1', '203.0.113.1', '224.0.0.1', '240.0.0.1', '255.255.255.255',
      '127.1', '2130706433', '0x7f000001', '0177.0.0.1'].map(host => 'http://' + host + '/'),
    ...['::', '::1', '::ffff:127.0.0.1', 'fe80::1', 'fc00::1', 'fd00::1', 'ff02::1', '2001:db8::1', '2002:7f00:1::', '3fff::1']
      .map(host => 'https://[' + host + ']/'),
    'https://dealer.example.com/\nscript', 'https://dealer.example.com/\u2028script',
    'https://dealer.example.com/%0ascript', 'https://dealer.example.com/%1f', 'https://dealer.example.com/%7f',
    'https://dealer.example.com/<script>', 'https://dealer.example.com:0/',
    'https://dealer.example.com/' + 'a'.repeat(2048),
  ];
  for (const dealerWebsite of urls) {
    const f = fixture();
    assert.equal((await f.call({ dealerWebsite })).status, 400, dealerWebsite);
    assert.equal(f.calls.length, 0, dealerWebsite);
  }
});

test('submitted website is metadata only and is never requested by the intake service', async () => {
  const f = fixture();
  assert.equal((await f.call()).status, 200);
  assert.ok(f.calls.every(call => call.url.startsWith(DATABASE) || call.url === 'https://api.resend.com/emails'));
  const notification = mailCalls(f, 'notification')[0];
  assert.equal(notification.body.text, 'Free dealership audit request\n\nDealer website: ' + INPUT.dealerWebsite
    + '\nDealership location: ' + INPUT.dealershipLocation + '\nEmail: ' + INPUT.email + '\n');
});

test('chunked oversized UTF-8 input is bounded before it reaches persistence', async () => {
  const f = fixture();
  const bytes = new TextEncoder().encode(JSON.stringify({ ...INPUT, dealershipLocation: '🚗'.repeat(2100) }));
  let cancelled = false;
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(bytes.slice(0, 4096));
      controller.enqueue(bytes.slice(4096, 8192));
      controller.enqueue(bytes.slice(8192));
    },
    cancel() { cancelled = true; },
  });
  const result = await f.handler(new Request('https://project.supabase.co/functions/v1/website-free-audit', {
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
    assert.doesNotMatch(output, /private|fixture|dealer\.example|Charleston|owner@example|203\.0\.113/);
    assert.equal(JSON.parse(output).ok, !persistenceFailed);
    if (persistenceFailed) assert.match(JSON.parse(output).message, /email support@dailyworkflows\.ai/);
    assert.ok(f.logs.length > 0);
    for (const entry of f.logs) assert.deepEqual(Object.keys(entry).sort(), ['event', 'stage', 'status']);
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
  assert.equal((await f.call({ dealershipLocation: 'Different City' })).status, 409);
  assert.equal(mailCalls(f).length, 2);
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
