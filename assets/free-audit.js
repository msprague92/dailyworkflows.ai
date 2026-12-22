(() => {
  'use strict';
  const form = document.getElementById('audit-form');
  if (!form) return;
  const fields = document.getElementById('audit-fields');
  const dealerWebsite = document.getElementById('audit-dealer-website');
  const location = document.getElementById('audit-location');
  const email = document.getElementById('audit-email');
  const website = document.getElementById('audit-website');
  const submit = document.getElementById('audit-submit');
  const status = document.getElementById('audit-status');
  const configRetry = document.getElementById('audit-config-retry');
  const success = document.getElementById('audit-success');
  let config = null, requestId = null, pending = false, loadingConfig = false;

  const showStatus = (message, state = '') => {
    status.textContent = message;
    status.dataset.state = state;
  };
  const withDeadline = async (url, options = {}) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      const response = await fetch(url, {...options, signal: controller.signal});
      const body = await response.json().catch(() => null);
      return {response, body};
    } finally { clearTimeout(timer); }
  };
  async function loadConfig() {
    if (loadingConfig || pending) return;
    loadingConfig = true;
    config = null;
    submit.disabled = true;
    configRetry.hidden = true;
    showStatus('Loading the audit request form…');
    try {
      const {response, body} = await withDeadline('/assets/free-audit-config.json', {cache:'no-store', credentials:'same-origin', redirect:'error'});
      if (!response.ok || body?.endpoint !== 'https://vdwbyntwemdhfnellfxo.supabase.co/functions/v1/website-free-audit'
          || typeof body.anonKey !== 'string' || body.anonKey.length < 8 || body.anonKey.length > 4096
          || /[\r\n]/.test(body.anonKey) || typeof crypto.randomUUID !== 'function') throw new Error('Unavailable');
      config = {endpoint:body.endpoint, anonKey:body.anonKey};
      submit.disabled = false;
      showStatus('');
    } catch {
      showStatus('The form is temporarily unavailable. Try again or email support@dailyworkflows.ai to request your free audit.', 'error');
      configRetry.hidden = false;
    } finally { loadingConfig = false; }
  }
  const edited = () => {
    requestId = null;
    dealerWebsite.setCustomValidity('');
    location.setCustomValidity('');
    if (!pending && config) showStatus('');
  };
  function publicWebsite(value) {
    const input = value.trim();
    // Accept a bare domain, but never reinterpret another scheme or userinfo as a host.
    if (!/^(?:https?:\/\/)?[^/?#:@\s]+(?::\d+)?(?:[/?#]|$)/i.test(input)
        || /[\u0000-\u001f\u007f\u2028\u2029<>\\]|%(?:0[0-9a-f]|1[0-9a-f]|7f)/i.test(input)) return '';
    let url;
    try { url = new URL(/^https?:\/\//i.test(input) ? input : 'https://' + input); }
    catch { return ''; }
    const host = url.hostname.replace(/\.$/, '');
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port === '0'
        || host.length > 253 || !host.includes('.') || /^\d+(?:\.\d+){3}$/.test(host)
        || /\.(?:localhost|local|localdomain|internal|lan|home|intranet|test|invalid|example|onion|home\.arpa)$/.test(host)
        || !host.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return '';
    url.hostname = host;
    url.hash = '';
    return url.href.length <= 2048 ? url.href : '';
  }
  fields.addEventListener('input', edited);
  fields.addEventListener('change', edited);
  configRetry.addEventListener('click', loadConfig);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (pending || !config || form.hidden) return;
    location.setCustomValidity(location.value.trim() ? '' : 'Enter your dealership location.');
    const publicUrl = publicWebsite(dealerWebsite.value);
    dealerWebsite.setCustomValidity(publicUrl ? '' : 'Enter a public dealership website such as www.example.com.');
    if (!form.reportValidity()) return;
    requestId ||= crypto.randomUUID();
    const body = {requestId, dealerWebsite:publicUrl, dealershipLocation:location.value.trim(), email:email.value.trim(), website:website.value.trim()};
    pending = true;
    fields.disabled = true;
    submit.disabled = true;
    submit.textContent = 'Sending request…';
    form.setAttribute('aria-busy', 'true');
    showStatus('Sending your free audit request…');
    try {
      const result = await withDeadline(config.endpoint, {
        method:'POST', credentials:'omit', redirect:'error', cache:'no-store',
        headers:{'Content-Type':'application/json', Authorization:'Bearer '+config.anonKey, apikey:config.anonKey},
        body:JSON.stringify(body),
      });
      if (!result.response.ok || result.body?.ok !== true) throw new Error('Unconfirmed');
      if (result.response.status === 202) {
        // The request is durable even if either email receipt is still pending.
        const message = document.getElementById('audit-success-message') || success.querySelector('p');
        message.textContent = 'Your audit request is saved. Email may be delayed. No need to submit again. For help, email support@dailyworkflows.ai.';
      }
      form.hidden = true;
      success.hidden = false;
      document.getElementById('audit-success-title').focus();
    } catch (error) {
      showStatus(error?.name === 'AbortError'
        ? 'Your request wasn’t confirmed in time. Please try again or email support@dailyworkflows.ai.'
        : 'Your request wasn’t confirmed. Please check your public website URL and contact details, then try again or email support@dailyworkflows.ai.', 'error');
      status.focus();
    } finally {
      pending = false;
      fields.disabled = false;
      submit.disabled = false;
      submit.textContent = 'Request my free audit';
      form.removeAttribute('aria-busy');
    }
  });
  void loadConfig();
})();
