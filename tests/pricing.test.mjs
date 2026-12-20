import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
const root = new URL('../',import.meta.url);
const read = name => readFile(new URL(name,root),'utf8');

test('dealership pricing consistently presents the monthly base and optional add-on',async()=>{
  const pages = await Promise.all(['index','automotive','appointment','marketplace-autopilot'].map(name=>read(name+'.html')));
  for(const source of pages){
    assert.ok(source.includes('$1,200') && source.includes('$400') && source.includes('Lead Pilot'));
    assert.equal(source.split("Dealers with more than 100 vehicles in inventory will receive a call about custom pricing.").length, 2);
    assert.doesNotMatch(source,/\$800\b|FLOOR400|sales-links/i);
  }
  const section=pages.at(-1).match(/<section [^>]*id="pricing"[\s\S]*?<\/section>/)?.[0];
  assert.match(section,/Marketplace Autopilot[\s\S]*\$1,200[\s\S]*Lead Pilot[\s\S]*Optional[\s\S]*\+\$400[\s\S]*\$1,600 \/ month/);
  assert.match(section,/href="\/appointment\.html"/);
  assert.match(section,/href="mailto:support@dailyworkflows\.ai/);
});

test('sales stay assisted across the public site',async()=>{
  const names=(await readdir(root)).filter(name=>name.endsWith('.html'));
  for(const source of await Promise.all(names.map(read))){
    assert.doesNotMatch(source,/(buy|checkout|js|pricing-table)\.stripe\.com|stripe-pricing-table/i);
  }
});

test('coverage and payment terms separate pricing from automation',async()=>{
  const terms=await read('terms.html');
  assert.ok(terms.includes("Dealers with more than 100 vehicles in inventory will receive a call about custom pricing."));
  assert.match(terms,/five days \(120 hours\) from the end of the paid period/);
  assert.doesNotMatch(terms,/10% above|10 days|trailing 30 days/);
});
