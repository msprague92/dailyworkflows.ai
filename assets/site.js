(() => {
  'use strict';
  const toggle = document.querySelector('.nav-toggle');
  const nav = document.getElementById('main-navigation');
  if (toggle && nav) {
    const close = () => { toggle.setAttribute('aria-expanded', 'false'); nav.classList.remove('is-open'); };
    toggle.addEventListener('click', () => {
      const opened = toggle.getAttribute('aria-expanded') !== 'true';
      toggle.setAttribute('aria-expanded', String(opened)); nav.classList.toggle('is-open', opened);
    });
    nav.addEventListener('click', event => { if (event.target.closest('a')) close(); });
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') { close(); toggle.focus(); } });
    document.addEventListener('click', event => { if (!event.target.closest('.site-header')) close(); });
  }

  const engine = document.querySelector('.engine');
  if (engine) {
    const motion = document.createElement('button'); motion.type='button'; motion.className='motion-control'; motion.textContent='Pause motion'; motion.setAttribute('aria-pressed','false');
    motion.addEventListener('click', () => {
      const paused = document.body.classList.toggle('motion-paused');
      motion.textContent = paused ? 'Resume motion' : 'Pause motion'; motion.setAttribute('aria-pressed', String(paused));
    });
    engine.append(motion);
  }

  const billingButtons = [...document.querySelectorAll('[data-billing]')];
  if (billingButtons.length) {
    document.body.classList.add('billing-enhanced');
    billingButtons.forEach(button => button.addEventListener('click', () => {
      const annual = button.dataset.billing === 'annual';
      billingButtons.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
      document.querySelectorAll('.plan-card').forEach(card => {
        const price = card.querySelector('[data-price]');
        const amount = Number(annual ? price.dataset.annual : price.dataset.monthly);
        price.textContent = '$' + amount.toLocaleString('en-US');
        card.querySelector('[data-period]').textContent = annual ? '/ year' : '/ month';
        card.querySelector('[data-billing-note]').textContent = annual ? '$' + (amount / 12).toLocaleString('en-US', {maximumFractionDigits: 2}) + '/mo equivalent · billed yearly' : 'Monthly billing · one location';
        const checkout = card.querySelector('.checkout-link');
        checkout.href = annual ? checkout.dataset.yearLink : checkout.dataset.monthLink;
        checkout.setAttribute('aria-label', checkout.textContent + (annual ? ', yearly billing' : ', monthly billing'));
      });
    }));
    const count = document.getElementById('vehicle-count');
    const recommendation = document.getElementById('plan-recommendation');
    count.addEventListener('input', () => {
      const n = count.valueAsNumber;
      let plan = null;
      if (!Number.isInteger(n) || n < 1 || n > 10000) recommendation.textContent='Enter a whole vehicle count from 1 to 10,000.';
      else if (n > 500) recommendation.textContent='More than 500 vehicles? Contact us for a custom plan.';
      else {
        plan = n <= 50 ? 'independent' : n <= 150 ? 'dealer' : 'franchise';
        recommendation.textContent = {independent:'Independent covers up to 50 vehicles.',dealer:'Dealer covers up to 150 vehicles.',franchise:'Franchise covers up to 500 vehicles.'}[plan];
      }
      document.querySelectorAll('[data-plan]').forEach(card => card.classList.toggle('is-recommended',card.dataset.plan===plan));
    });
  }

  const tabs = [...document.querySelectorAll('[data-workflow]')];
  const states = {
    inventory:{eyebrow:'YOUR INVENTORY, CONNECTED',title:'One source of truth.',description:'The app reads the vehicles on your dealership website: VIN, price, mileage, vehicle details, and photos. That current inventory guides the work.',rows:[['2023 Toyota Camry','VIN and vehicle facts matched','Ready'],['2021 Ford F-150','Current price: $29,500','Changed'],['2022 Honda CR-V','Absent from complete inventory','Sold']]},
    manage:{eyebrow:'THE ROUTINE, HANDLED',title:'Listings that keep up.',description:'New vehicles become listings. Existing listings get price changes, eligible renewals, and sold handling. The app checks vehicle identity and existing listings before acting.',rows:[['2023 Toyota Camry','New inventory and verified photos','Submitted'],['2021 Ford F-150','Existing listing matches the VIN','Updated'],['2022 Honda CR-V','Sold inventory, matching listing','Marked sold']]},
    report:{eyebrow:'A CLEAR VIEW OF THE WORK',title:'Know where things stand.',description:'The run report records what happened and flags anything that needs attention. Routine listing work runs on schedule; uncertain states stay visible for follow-up.',rows:[['New inventory','Fresh submissions recorded','5 submitted'],['Listing maintenance','Prices, renewals, and sold status','Recorded'],['Next scheduled run','PC awake · Windows signed in · app in tray','9 p.m. ET']]}
  };
  const activateTab = tab => {
    tabs.forEach(item=>{item.setAttribute('aria-selected',String(item===tab));item.tabIndex=item===tab?0:-1;});
    const state=states[tab.dataset.workflow];
    document.getElementById('workflow-panel').setAttribute('aria-labelledby',tab.id);
    document.getElementById('demo-eyebrow').textContent=state.eyebrow;
    document.getElementById('demo-title').textContent=state.title;
    document.getElementById('demo-description').textContent=state.description;
    const feed=document.getElementById('demo-feed');
    [...feed.children].forEach((row,i)=>{
      const text=row.children[1]; text.firstChild.textContent=state.rows[i][0]; text.querySelector('small').textContent=state.rows[i][1]; row.querySelector('.demo-state').textContent=state.rows[i][2];
    });
  };
  tabs.forEach((tab,index)=>{
    tab.addEventListener('click',()=>activateTab(tab));
    tab.addEventListener('keydown',event=>{
      let next;
      if(event.key==='ArrowRight'||event.key==='ArrowDown') next=(index+1)%tabs.length;
      if(event.key==='ArrowLeft'||event.key==='ArrowUp') next=(index+tabs.length-1)%tabs.length;
      if(event.key==='Home') next=0;
      if(event.key==='End') next=tabs.length-1;
      if(next!==undefined){event.preventDefault();activateTab(tabs[next]);tabs[next].focus();}
    });
  });

  // A release owner can set a verified modern installer URL without editing the page.
  // Until then, preserve the actual welcome-email/support delivery flow.
  if (document.getElementById('installer-download')) {
    fetch('/assets/download-config.json',{cache:'no-store'}).then(response=>response.ok?response.json():null).then(config=>{
      if(!config?.installerUrl||!config.version) return;
      const url=new URL(config.installerUrl);
      const supportedHost=url.hostname==='vdwbyntwemdhfnellfxo.supabase.co'||(url.hostname==='github.com'&&url.pathname.startsWith('/msprague92/'));
      const version=/^(\d+)\.(\d+)\.(\d+)$/.exec(config.version);
      const modern=version&&(Number(version[1])>0||Number(version[2])>9||(Number(version[2])===9&&Number(version[3])>=13));
      if(url.protocol!=='https:'||!supportedHost||!url.pathname.toLowerCase().endsWith('.exe')||!modern) return;
      const link=document.getElementById('installer-download');
      link.href=url.href;link.textContent='Download Windows setup';
      document.getElementById('download-description').textContent='Download the current Windows setup package, version '+config.version+'. Keep your welcome email and access code nearby for activation.';
      document.getElementById('installer-note').textContent='An active subscription is required. Need your access code? Contact support using your dealership name and checkout email.';
    }).catch(()=>{/* Support handoff remains usable if configuration cannot load. */});
  }
})();
