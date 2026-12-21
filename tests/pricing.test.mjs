import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
const root = new URL('../',import.meta.url);
const read = name => readFile(new URL(name,root),'utf8');

test('one offering includes both products at the standard monthly price with custom annual quotes',async()=>{
  const pages = await Promise.all(['index','automotive','appointment','marketplace-autopilot'].map(name=>read(name+'.html')));
  for(const source of pages){
    assert.ok(source.includes('$1,200'));
    assert.ok(source.includes('Marketplace Autopilot') && source.includes('Lead Pilot'));
    assert.match(source,/one dealership location/i);
    assert.match(source,/annual[\s\S]*custom quote/i);
  }
  const section=pages.at(-1).match(/<section [^>]*id="pricing"[\s\S]*?<\/section>/)?.[0];
  assert.ok(section,'Product pricing section is missing');
  const text=section.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ');
  assert.match(text,/includes Marketplace Autopilot and Lead Pilot for one dealership location/);
  assert.match(text,/\$1,200 \/ month/);
  assert.match(text,/Annual prepaid[\s\S]*Custom quote/);
  assert.deepEqual(text.match(/\$[\d,]+/g),['$1,200'],'Only the standard monthly amount is published');
  assert.match(section,/href="\/appointment\.html"/);
  assert.match(section,/href="mailto:support@dailyworkflows\.ai/);
});

test('public pages and metadata contain no obsolete fees, thresholds, or online checkout',async()=>{
  const names=(await readdir(root)).filter(name=>name.endsWith('.html'));
  for(const name of names){
    const source=await read(name);
    assert.doesNotMatch(source,/(buy|checkout|js|pricing-table)\.stripe\.com|stripe-pricing-table/i);
    assert.doesNotMatch(source,/\$(?:799|7,?990|1,?598|1,?600|400)\b|(?:two|2)[ -]months? free|(?:annual|prepaid) savings|\b100\s+(?:vehicles|cars)\b|optional\s+(?:Lead\s+Pilot|add-on)|Lead\s+Pilot\s*(?:·|:|—|-)?\s*(?:optional|add-on)|pricing-optional/i,name);
    assert.doesNotMatch(source,/\$[\d,]+\s*(?:\/|per)\s*year/i,name+' fixed annual amount');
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
  assert.match(terms,/standard price is \$1,200 per month for one dealership location/);
  assert.match(terms,/Prepaid annual pricing is available by custom quote/);
  assert.match(terms,/agreed annual price paid in full in advance/i);
  assert.match(terms,/order confirms your price, billing frequency and any agreed discount/);
  assert.match(terms,/five days \(120 hours\) from the end of the paid period/);
  assert.doesNotMatch(terms,/10% above|10 days|trailing 30 days/);
});
