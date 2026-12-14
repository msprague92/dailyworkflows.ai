(() => {
  'use strict';
  const menu = document.querySelector('.nav-toggle');
  const nav = document.getElementById('main-navigation');
  if (menu && nav) {
    const close = () => {
      menu.setAttribute('aria-expanded', 'false');
      nav.classList.remove('is-open');
    };
    menu.addEventListener('click', () => {
      const open = menu.getAttribute('aria-expanded') !== 'true';
      menu.setAttribute('aria-expanded', String(open));
      nav.classList.toggle('is-open', open);
    });
    nav.addEventListener('click', event => { if (event.target.closest('a')) close(); });
    document.addEventListener('click', event => { if (!event.target.closest('.site-header')) close(); });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
        close();
        menu.focus();
      }
    });
  }

  const billingButtons = [...document.querySelectorAll('[data-billing]')];
  if (billingButtons.length) {
    billingButtons.forEach(button => button.addEventListener('click', () => {
      const yearly = button.dataset.billing === 'annual';
      billingButtons.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
      document.querySelectorAll('.plan-card').forEach(card => {
        const price = card.querySelector('[data-price]');
        const amount = Number(yearly ? price.dataset.annual : price.dataset.monthly);
        price.textContent = '$' + amount.toLocaleString('en-US');
        card.querySelector('[data-period]').textContent = yearly ? '/ year' : '/ month';
        card.querySelector('[data-billing-note]').textContent = yearly
          ? '$' + (amount / 12).toLocaleString('en-US', { maximumFractionDigits: 2 }) + '/mo equivalent · billed yearly'
          : 'Billed monthly';
        const checkout = card.querySelector('.checkout-link');
        checkout.href = yearly ? checkout.dataset.yearLink : checkout.dataset.monthLink;
        checkout.setAttribute('aria-label', checkout.textContent + (yearly ? ', yearly billing' : ', monthly billing'));
      });
    }));
    document.body.classList.add('billing-enhanced');
  }

  // Keep the existing welcome-email handoff until an approved current installer is configured.
  const installer = document.getElementById('installer-download');
  if (installer) {
    fetch('/assets/download-config.json', { cache: 'no-store' })
      .then(response => response.ok ? response.json() : null)
      .then(config => {
        if (!config?.installerUrl || !config.version) return;
        const url = new URL(config.installerUrl);
        const official = url.hostname === 'vdwbyntwemdhfnellfxo.supabase.co'
          || (url.hostname === 'github.com' && url.pathname.startsWith('/msprague92/'));
        const version = /^(\d+)\.(\d+)\.(\d+)$/.exec(config.version);
        const current = version && (Number(version[1]) > 0 || Number(version[2]) > 9
          || (Number(version[2]) === 9 && Number(version[3]) >= 13));
        if (url.protocol !== 'https:' || !official || !url.pathname.toLowerCase().endsWith('.exe') || !current) return;
        installer.href = url.href;
        installer.textContent = 'Download Windows setup';
        document.getElementById('download-description').textContent = 'Download Windows setup, version ' + config.version + '. Keep your welcome email and access code nearby for activation.';
        document.getElementById('installer-note').textContent = 'An active subscription is required. Need your access code? Contact support with your dealership name and checkout email.';
      })
      .catch(() => { /* The email/support link remains available. */ });
  }
})();
