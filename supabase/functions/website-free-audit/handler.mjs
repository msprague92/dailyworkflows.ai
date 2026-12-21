const ORIGINS = new Set(['https://dailyworkflows.ai', 'https://www.dailyworkflows.ai']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CONTROL = /[\u0000-\u001f\u007f]/;
const REQUEST_BYTES = 8 * 1024;
const RESPONSE_BYTES = 16 * 1024;
const TIMEOUT_MS = 10_000;
const RECIPIENT = 'support@dailyworkflows.ai';
const SUBJECT = '[WorkflowAI] Free dealership audit request';
const CONFIRMATION_SUBJECT = 'We received your free audit request | Workflow AI';
const CONFIRMATION_TEXT = "Your free dealership audit request has been saved.\n\n"
  + "Our team will follow up to arrange a read-only review of your public inventory website. "
  + "Any comparison with your Facebook listings will be separately arranged with your permission.\n\n"
  + "You do not need to share passwords or grant account access for this request. "
  + "Submitting it does not make a purchase or guarantee any particular outcome.\n\n"
  + "Questions? Reply to this email or contact support@dailyworkflows.ai.\n\n"
  + "Workflow AI\nhttps://dailyworkflows.ai\n";
const FIELDS = ['requestId', 'dealerWebsite', 'dealershipLocation', 'email', 'website'];
const encoder = new TextEncoder();

const messages = {
  400: 'Please check your dealership website, location, and email, then try again.',
  403: 'Please submit your request from dailyworkflows.ai.',
  405: 'Please use the free audit form to send your request.',
  409: 'This request has changed. Please refresh the page and try again.',
  429: 'Too many requests. Please wait before trying again, or email support@dailyworkflows.ai.',
  503: "We couldn't send your request just now. Please try again, or email support@dailyworkflows.ai.",
};

class RequestError extends Error {
  constructor(status) {
    super('Free audit request failed');
    this.status = status;
  }
}

function response(origin, status, body) {
  const headers = {
    'cache-control': 'no-store',
    'content-type': 'application/json; charset=utf-8',
    'x-content-type-options': 'nosniff',
    vary: 'Origin',
  };
  if (ORIGINS.has(origin)) {
    headers['access-control-allow-origin'] = origin;
    headers['access-control-allow-methods'] = 'POST, OPTIONS';
    headers['access-control-allow-headers'] = 'authorization, apikey, content-type, x-client-info';
  }
  if (status === 405) headers.allow = 'POST, OPTIONS';
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers });
}

async function readJson(message, limit, signal) {
  const declared = message.headers.get('content-length');
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > limit)) throw new Error('Invalid size');
  if (!message.body) throw new Error('Missing body');
  if (signal.aborted) throw new Error('Request ended');
  const reader = message.body.getReader();
  let onAbort;
  const aborted = new Promise((_, reject) => {
    onAbort = () => reject(new Error('Request ended'));
    signal.addEventListener('abort', onAbort, { once: true });
  });
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const part = await Promise.race([reader.read(), aborted]);
      if (part.done) break;
      if (!(part.value instanceof Uint8Array)) throw new Error('Invalid body');
      length += part.value.byteLength;
      if (length > limit) throw new Error('Invalid size');
      chunks.push(part.value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } finally {
    signal.removeEventListener('abort', onAbort);
    void reader.cancel().catch(() => {});
    try { reader.releaseLock(); } catch { /* A pending read will settle after cancellation. */ }
  }
}

function validEmail(value) {
  if (value.length > 254 || CONTROL.test(value) || /\s/.test(value)) return false;
  const parts = value.split('@');
  if (parts.length !== 2 || !parts[0] || parts[0].length > 64
      || !/^[A-Za-z0-9.!#$%&'*+/=?^_\x60{|}~-]+$/.test(parts[0])
      || parts[0].startsWith('.') || parts[0].endsWith('.') || parts[0].includes('..')) return false;
  const labels = parts[1].split('.');
  return labels.length >= 2 && labels.every(label => label.length <= 63
    && /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(label));
}

function publicHostname(host) {
  // URL already canonicalizes numeric IPv4 variants, so private shortcuts and
  // hexadecimal/octal spellings cannot pass as ordinary public hostnames.
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const [a, b, c] = host.split('.').map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224
      || a === 100 && b >= 64 && b <= 127
      || a === 169 && b === 254
      || a === 172 && b >= 16 && b <= 31
      || a === 192 && (b === 168 || b === 0 && (c === 0 || c === 2) || b === 88 && c === 99)
      || a === 198 && (b === 18 || b === 19 || b === 51 && c === 100)
      || a === 203 && b === 0 && c === 113);
  }
  if (host.startsWith('[')) {
    const words = host.slice(1, -1).split(':');
    const first = Number.parseInt(words[0] || '0', 16);
    const second = Number.parseInt(words[1] || '0', 16);
    // Accept global-unicast IPv6 only; exclude special-use/documentation and
    // deprecated 6to4 ranges. This also rejects mapped private IPv4 addresses.
    return first >= 0x2000 && first <= 0x3fff && first !== 0x2002
      && !(first === 0x2001 && (second <= 0x01ff || second === 0x0db8))
      && !(first === 0x3fff && second <= 0x0fff);
  }
  if (host.length > 253 || /(?:^|\.)(?:localhost|local|localdomain|internal|lan|home|intranet|test|invalid|example|onion)$/.test(host)
      || host.endsWith('.home.arpa')) return false;
  const labels = host.split('.');
  return labels.length >= 2 && labels.every(label => label.length <= 63
    && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label));
}

function canonicalDealerWebsite(value) {
  if (value.length > 2048 || CONTROL.test(value) || /[\u2028\u2029<>\\]/.test(value)
      || /%(?:0[0-9a-f]|1[0-9a-f]|7f)/i.test(value)) throw new RequestError(400);
  let url;
  try { url = new URL(value.trim()); } catch { throw new RequestError(400); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password
      || !publicHostname(url.hostname.toLowerCase().replace(/\.$/, '')) || url.port === '0') throw new RequestError(400);
  url.hostname = url.hostname.toLowerCase().replace(/\.$/, '');
  url.hash = '';
  const canonical = url.href;
  if (canonical.length > 2048) throw new RequestError(400);
  return canonical;
}

function validateInput(value) {
  if (!value || Array.isArray(value) || typeof value !== 'object'
      || Object.keys(value).length !== FIELDS.length || !FIELDS.every(field => Object.hasOwn(value, field))
      || !FIELDS.every(field => typeof value[field] === 'string')
      || !UUID.test(value.requestId) || value.website !== '') throw new RequestError(400);
  const input = {
    requestId: value.requestId.toLowerCase(),
    dealerWebsite: canonicalDealerWebsite(value.dealerWebsite),
    dealershipLocation: value.dealershipLocation.trim(),
    email: value.email.trim().toLowerCase(),
  };
  if (!input.dealershipLocation || [...input.dealershipLocation].length > 120
      || CONTROL.test(value.dealershipLocation) || /[\u2028\u2029]/.test(value.dealershipLocation)
      || CONTROL.test(value.email) || !validEmail(input.email)) throw new RequestError(400);
  return input;
}

function databaseConfig(env) {
  const url = new URL(env.SUPABASE_URL);
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash
      || !['', '/'].includes(url.pathname) || typeof key !== 'string' || !/^[\x21-\x7e]{1,8192}$/.test(key)) {
    throw new Error('Database configuration unavailable');
  }
  return { base: url.origin + '/rest/v1/', key };
}

function forwardedIp(request) {
  const raw = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
  if (!raw || raw.length > 64) return 'unknown';
  if (/^[0-9.]+$/.test(raw)) {
    const parts = raw.split('.');
    if (parts.length === 4 && parts.every(part => /^\d{1,3}$/.test(part) && Number(part) <= 255)) {
      return parts.map(Number).join('.');
    }
  } else if (/^[a-f0-9:.]+$/i.test(raw) && raw.includes(':')) {
    try { return new URL('http://[' + raw + ']/').hostname.toLowerCase().replace(/^\[|\]$/g, ''); }
    catch { /* Unknown addresses share the fixed fallback bucket. */ }
  }
  return 'unknown';
}

async function networkHash(request, key, cryptoImpl) {
  const signingKey = await cryptoImpl.subtle.importKey('raw', encoder.encode(key),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signed = await cryptoImpl.subtle.sign('HMAC', signingKey, encoder.encode(forwardedIp(request)));
  return [...new Uint8Array(signed)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

/** The platform validates the caller JWT; this handler accepts only the public website origins. */
export function createFreeAuditHandler({
  env = {}, fetchImpl = globalThis.fetch, now = () => new Date(), cryptoImpl = globalThis.crypto,
  log = () => {},
} = {}) {
  async function fetchJson(url, init) {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const upstream = await fetchImpl(url, { ...init, signal, redirect: 'error' });
    if (upstream.redirected || upstream.url && upstream.url !== url) throw new Error('Unexpected destination');
    const body = await readJson(upstream, RESPONSE_BYTES, signal);
    return { upstream, body };
  }

  return async request => {
    const origin = request.headers.get('origin') ?? '';
    let stage = 'validation';
    let persisted = false;
    try {
      if (!ORIGINS.has(origin)) throw new RequestError(403);
      if (request.method === 'OPTIONS') {
        const method = request.headers.get('access-control-request-method');
        if (method && method !== 'POST') throw new RequestError(405);
        return response(origin, 204);
      }
      if (request.method !== 'POST') throw new RequestError(405);
      if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
        throw new RequestError(400);
      }
      let input;
      try {
        const signal = AbortSignal.any([request.signal, AbortSignal.timeout(TIMEOUT_MS)]);
        input = validateInput(await readJson(request, REQUEST_BYTES, signal));
      } catch { throw new RequestError(400); }
      const database = databaseConfig(env);
      const headers = { apikey: database.key, authorization: 'Bearer ' + database.key, 'content-type': 'application/json' };
      stage = 'persistence';
      const stored = await fetchJson(database.base + 'rpc/submit_website_free_audit', {
        method: 'POST', headers, body: JSON.stringify({
          p_request_id: input.requestId,
          p_dealer_website: input.dealerWebsite,
          p_dealership_location: input.dealershipLocation,
          p_email: input.email,
          p_network_hash: await networkHash(request, database.key, cryptoImpl),
        }),
      });
      if (!stored.upstream.ok) {
        if (stored.body?.message === 'rate_limited') throw new RequestError(429);
        if (stored.body?.message === 'request_conflict') throw new RequestError(409);
        throw new Error('Persistence unavailable');
      }
      if (stored.body?.request_id !== input.requestId || typeof stored.body?.notification_sent !== 'boolean'
          || typeof stored.body?.confirmation_sent !== 'boolean') {
        throw new Error('Persistence unconfirmed');
      }
      persisted = true;
      const deliveries = [];
      if (!stored.body.notification_sent) deliveries.push({
        kind: 'notification', idempotencyKey: 'website-free-audit-notification-' + input.requestId,
        payload: {
          to: [RECIPIENT], subject: SUBJECT, reply_to: input.email,
          text: 'Free dealership audit request\n\nDealer website: ' + input.dealerWebsite
            + '\nDealership location: ' + input.dealershipLocation + '\nEmail: ' + input.email + '\n',
        },
      });
      if (!stored.body.confirmation_sent) deliveries.push({
        kind: 'confirmation', idempotencyKey: 'website-free-audit-confirmation-' + input.requestId,
        payload: {
          to: [input.email.toLowerCase()], subject: CONFIRMATION_SUBJECT, reply_to: RECIPIENT,
          text: CONFIRMATION_TEXT,
        },
      });
      if (deliveries.length === 0) return response(origin, 200, { ok: true });

      stage = 'notification_configuration';
      const mailKey = env.WFA_SUPPORT_RESEND_API_KEY || env.RESEND_API_KEY;
      const from = env.ALERT_EMAIL_FROM || 'Workflow AI <alerts@dailyworkflows.ai>';
      if (typeof mailKey !== 'string' || !/^[\x21-\x7e]{1,8192}$/.test(mailKey)
          || typeof from !== 'string' || from.length > 320 || CONTROL.test(from)) throw new Error('Sender unavailable');
      // Each recipient has its own receipt and provider key. One failure never blocks the other email.
      const completed = await Promise.all(deliveries.map(async ({ kind, idempotencyKey, payload }) => {
        let deliveryStage = kind;
        try {
          const sent = await fetchJson('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              authorization: 'Bearer ' + mailKey,
              'content-type': 'application/json',
              'Idempotency-Key': idempotencyKey,
            },
            body: JSON.stringify({ from, ...payload }),
          });
          if (!sent.upstream.ok || typeof sent.body?.id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(sent.body.id)) {
            throw new Error('Delivery unconfirmed');
          }
          const sentAtColumn = kind + '_sent_at', idColumn = kind + '_id';
          deliveryStage = kind + '_receipt';
          const marked = await fetchJson(database.base + 'website_free_audit_requests?request_id=eq.' + input.requestId
            + '&select=request_id,' + sentAtColumn + ',' + idColumn, {
            method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' },
            body: JSON.stringify({ [sentAtColumn]: now().toISOString(), [idColumn]: sent.body.id }),
          });
          const receipt = Array.isArray(marked.body) && marked.body.length === 1 ? marked.body[0] : null;
          if (!marked.upstream.ok || receipt?.request_id !== input.requestId || receipt[idColumn] !== sent.body.id
              || typeof receipt[sentAtColumn] !== 'string' || !Number.isFinite(Date.parse(receipt[sentAtColumn]))) {
            throw new Error('Delivery record unconfirmed');
          }
          return true;
        } catch {
          try { log({ event: 'website_free_audit_failed', stage: deliveryStage, status: 503 }); } catch { /* Best effort. */ }
          return false;
        }
      }));
      return response(origin, completed.every(Boolean) ? 200 : 202, { ok: true });
    } catch (error) {
      const status = error instanceof RequestError ? error.status : 503;
      if (status === 503) {
        try { log({ event: 'website_free_audit_failed', stage, status }); } catch { /* Logging never changes the response. */ }
        if (persisted) return response(origin, 202, { ok: true });
      }
      return response(origin, status, { ok: false, message: messages[status] });
    }
  };
}
