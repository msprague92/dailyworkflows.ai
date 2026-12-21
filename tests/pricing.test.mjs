import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
const root = new URL('../',import.meta.url);
const read = name => readFile(new URL(name,root),'utf8');

test('one offering includes both products with monthly or annual prepaid billing',async()=>{
  const pages = await Promise.all(['index','automotive','appointment','marketplace-autopilot'].map(name=>read(name+'.html')));
  for(const source of pages){
    assert.ok(source.includes('$799') && source.includes('$7,990'));
    assert.ok(source.includes('Marketplace Autopilot') && source.includes('Lead Pilot'));
    assert.match(source,/one dealership location/i);
    assert.match(source,/two months free/i);
    assert.ok(source.includes('$1,598'));
  }
  const section=pages.at(-1).match(/<section [^>]*id="pricing"[\s\S]*?<\/section>/)?.[0];
  assert.ok(section,'Product pricing section is missing');
  const text=section.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ');
  assert.match(text,/includes Marketplace Autopilot and Lead Pilot for one dealership location/);
  assert.match(text,/\$799 \/ month/);
  assert.match(text,/\$7,990 \/ year prepaid/);
  assert.match(text,/Two months free with annual prepayment/);
  const monthly=Number(text.match(/\$(\d+) \/ month/)[1]);
  const annual=Number(text.match(/\$([\d,]+) \/ year prepaid/)[1].replaceAll(',',''));
  const savings=Number(text.match(/Save \$([\d,]+)/)[1].replaceAll(',',''));
  assert.equal(annual,monthly*10,'Annual prepayment must equal ten monthly payments');
  assert.equal(savings,monthly*12-annual,'Published savings must match twelve monthly payments');
  assert.match(section,/href="\/appointment\.html"/);
  assert.match(section,/href="mailto:support@dailyworkflows\.ai/);
});

test('public pages and metadata contain no obsolete fees, thresholds, or online checkout',async()=>{
  const names=(await readdir(root)).filter(name=>name.endsWith('.html'));
  for(const name of names){
    const source=await read(name);
    assert.doesNotMatch(source,/(buy|checkout|js|pricing-table)\.stripe\.com|stripe-pricing-table/i);
    assert.doesNotMatch(source,/\$(?:1,?200|1,?600|400)\b|\b100\s+(?:vehicles|cars)\b|custom\s+pricing|optional\s+(?:Lead\s+Pilot|add-on)|Lead\s+Pilot\s*(?:·|:|—|-)?\s*(?:optional|add-on)|pricing-optional/i,name);
  }
});

test('free audit is linked from navigation and prominent sales-page calls to action',async()=>{
  const names=(await readdir(root)).filter(name=>name.endsWith('.html'));
  for(const name of names){
    const source=await read(name);
    const navigation=source.match(/<nav class="main-nav"[\s\S]*?<\/nav>/)?.[0];
    const footer=source.match(/<nav aria-label="Footer navigation"[\s\S]*?<\/nav>/)?.[0];
    assert.match(navigation,/href="\/automotive\.html"/,name+' Automotive navigation');
    assert.match(navigation,/href="\/free-audit\.html"/,name+' audit navigation');
    assert.match(footer,/href="\/free-audit\.html"/,name+' audit footer');
  }
  for(const name of ['index.html','automotive.html','marketplace-autopilot.html']){
    const hero=(await read(name)).match(/<main\b[\s\S]*?<section\b[\s\S]*?<\/section>/)?.[0];
    assert.match(hero,/<a class="button button-primary" href="\/free-audit\.html">Free dealership audit/,name+' prominent audit CTA');
  }
});

test('coverage and prepaid payment terms retain the five-day renewal grace',async()=>{
  const terms=await read('terms.html');
  assert.match(terms,/includes Marketplace Autopilot and Lead Pilot for one dealership location/);
  assert.match(terms,/\$799 per month or \$7,990 per year prepaid/);
  assert.match(terms,/annual price is paid in full in advance/i);
  assert.match(terms,/five days \(120 hours\) from the end of the paid period/);
  assert.doesNotMatch(terms,/10% above|10 days|trailing 30 days/);
});
