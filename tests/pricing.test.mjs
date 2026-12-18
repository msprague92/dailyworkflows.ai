import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
const root = new URL('../',import.meta.url);
const read = name => readFile(new URL(name,root),'utf8');

test('dealership pricing consistently presents the monthly base and optional add-on',async()=>{
  const pages = await Promise.all(['index','automotive','appointment','marketplace-autopilot'].map(name=>read(name+'.html')));
  for(const source of pages){
    assert.ok(source.includes('$1,200') && source.includes('$400') && source.includes('AI CRM'));
    assert.doesNotMatch(source,/\$800\b|FLOOR400|sales-links/i);
  }
  const section=pages.at(-1).match(/<section [^>]*id="pricing"[\s\S]*?<\/section>/)?.[0];
  assert.match(section,/Marketplace Autopilot[\s\S]*\$1,200[\s\S]*AI CRM[\s\S]*Optional[\s\S]*\+\$400[\s\S]*\$1,600 \/ month/);
  assert.match(section,/href="\/appointment\.html"/);
  assert.match(section,/href="mailto:support@dailyworkflows\.ai/);
});

test('sales stay assisted across the public site',async()=>{
  const names=(await readdir(root)).filter(name=>name.endsWith('.html'));
  for(const source of await Promise.all(names.map(read))){
    assert.doesNotMatch(source,/(buy|checkout|js|pricing-table)\.stripe\.com|stripe-pricing-table/i);
  }
});
