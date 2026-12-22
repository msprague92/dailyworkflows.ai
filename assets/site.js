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

  // Each link still opens its screenshot if scripting is unavailable.
  for (const tour of document.querySelectorAll('[data-tour]')) {
    const options = Array.from(tour.querySelectorAll('[data-screen]'));
    const screens = options.map(option => tour.querySelector('#screen-' + option.dataset.screen));
    if (screens.some(screen => !screen)) continue;
    options.forEach((option, index) => {
      option.setAttribute('aria-controls', screens[index].id);
      option.addEventListener('click', event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button > 0) return;
        event.preventDefault();
        options.forEach((item, i) => {
          screens[i].hidden = i !== index;
          if (i === index) item.setAttribute('aria-current', 'true');
          else item.removeAttribute('aria-current');
        });
      });
    });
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
        document.getElementById('installer-note').textContent = 'An active subscription is required. Need your access code? Contact support with your dealership name and subscription email.';
      })
      .catch(() => { /* The email/support link remains available. */ });
  }
})();
