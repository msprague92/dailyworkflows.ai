(() => {
  'use strict';
  const form = document.getElementById('appointment-form');
  if (!form) return;
  const fields = document.getElementById('appointment-fields');
  const dealership = document.getElementById('dealership-name');
  const phone = document.getElementById('appointment-phone');
  const email = document.getElementById('appointment-email');
  const website = document.getElementById('appointment-website');
  const submit = document.getElementById('appointment-submit');
  const status = document.getElementById('appointment-status');
  const configRetry = document.getElementById('appointment-config-retry');
  const success = document.getElementById('appointment-success');
  let config = null;
  let requestId = null;
  let pending = false;
  let loadingConfig = false;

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
    } finally {
      clearTimeout(timer);
    }
  };
  async function loadConfig() {
    if (loadingConfig || pending) return;
    loadingConfig = true;
    config = null;
    submit.disabled = true;
    configRetry.hidden = true;
    showStatus('Loading the appointment form…');
    try {
      const {response, body} = await withDeadline('/assets/appointment-config.json', {cache: 'no-store', credentials: 'same-origin', redirect: 'error'});
      if (!response.ok || !body || typeof body.endpoint !== 'string' || typeof body.anonKey !== 'string'
          || body.anonKey.length < 8 || body.anonKey.length > 4096 || /[\r\n]/.test(body.anonKey)
          || typeof crypto.randomUUID !== 'function') throw new Error('Form configuration unavailable');
      const endpoint = new URL(body.endpoint);
      if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
        throw new Error('Form configuration unavailable');
      }
      config = {endpoint: endpoint.href, anonKey: body.anonKey};
      submit.disabled = false;
      showStatus('');
    } catch {
      showStatus('The form is temporarily unavailable. Try again or email support@dailyworkflows.ai.', 'error');
      configRetry.hidden = false;
    } finally {
      loadingConfig = false;
    }
  }
  const edited = () => {
    requestId = null;
    dealership.setCustomValidity('');
    phone.setCustomValidity('');
    if (!pending && config) showStatus('');
  };
  fields.addEventListener('input', edited);
  fields.addEventListener('change', edited);
  configRetry.addEventListener('click', loadConfig);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (pending || !config || form.hidden) return;
    dealership.setCustomValidity(dealership.value.trim() ? '' : 'Enter your dealership name.');
    const phoneDigits = phone.value.replace(/\D/g, '');
    phone.setCustomValidity(phoneDigits.length >= 7 && phoneDigits.length <= 20
      ? '' : 'Enter a phone number with 7 to 20 digits.');
    if (!form.reportValidity()) return;
    if (!requestId) requestId = crypto.randomUUID();
    const body = {
      dealershipName: dealership.value.trim(),
      phone: phone.value.trim(),
      email: email.value.trim(),
      website: website.value.trim(),
      requestId,
    };
    pending = true;
    fields.disabled = true;
    submit.disabled = true;
    submit.textContent = 'Sending request…';
    form.setAttribute('aria-busy', 'true');
    showStatus('Sending your appointment request…');
    try {
      const result = await withDeadline(config.endpoint, {
        method: 'POST', credentials: 'omit', redirect: 'error', cache: 'no-store',
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + config.anonKey, apikey: config.anonKey},
        body: JSON.stringify(body),
      });
      if (!result.response.ok || result.body?.ok !== true) throw new Error('Request not confirmed');
      if (result.response.status === 202) {
        // The request is durable even if either email receipt is still pending.
        const message = document.getElementById('appointment-success-message') || success.querySelector('p');
        message.textContent = 'Your request is saved. Email may be delayed. No need to submit again. We’ll contact you to arrange a time. For help, email support@dailyworkflows.ai.';
      }
      form.hidden = true;
      success.hidden = false;
      document.getElementById('appointment-success-title').focus();
    } catch (error) {
      showStatus(error?.name === 'AbortError'
        ? 'Your request wasn’t confirmed in time. Please try again or email support@dailyworkflows.ai.'
        : 'Your request wasn’t confirmed. Please try again or email support@dailyworkflows.ai.', 'error');
      status.focus();
    } finally {
      pending = false;
      fields.disabled = false;
      submit.disabled = false;
      submit.textContent = 'Request a demo';
      form.removeAttribute('aria-busy');
    }
  });
  void loadConfig();
})();
