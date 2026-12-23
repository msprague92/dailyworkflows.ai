import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';

const source = file => readFile(new URL('../' + file, import.meta.url), 'utf8');

test('each dealer tour choice has a working standalone image and accessible preview', async () => {
  const html = await source('marketplace-autopilot.html');
  const choices = [...html.matchAll(/<a href="([^"]+)" data-screen="([^"]+)"[^>]*>/g)];
  assert.deepEqual(choices.map(m => m[2]), ['overview', 'nightly', 'vehicle', 'reports']);
  for (const [, href, name] of choices) {
    assert.equal(href, '/assets/img/dealer-' + name + '.webp');
    const figure = html.split('<figure id="screen-' + name + '"')[1].split('</figure>')[0];
    assert.ok(figure.includes('src="' + href + '"'));
    assert.ok(figure.includes('href="' + href + '"'));
    assert.match(figure, /Sample dealership data/);
    assert.match(figure, /alt="[^"]+"/);
    assert.ok((await stat(new URL('..' + href, import.meta.url))).size > 0);
  }
});

test('mobile intake allows a domain without a scheme and announces the saved status on focus', async () => {
  for (const [file, id] of [['free-audit.html', 'audit'], ['appointment.html', 'appointment']]) {
    const html = await source(file);
    assert.ok(html.includes('aria-describedby="' + id + '-success-message"'));
    assert.ok(html.includes('<p id="' + id + '-success-message">'));
    if (id === 'audit') assert.match(html, /name="dealerWebsite" type="text" inputmode="url"/);
  }
});

test('public dealer pages share the correct canonical URL and a branded card', async () => {
  for (const file of ['index', 'automotive', 'marketplace-autopilot', 'free-audit', 'appointment']) {
    const page = await source(file + '.html');
    const url = 'https://dailyworkflows.ai/' + (file === 'index' ? '' : file + '.html');
    assert.ok(page.includes('property="og:url" content="' + url + '"'));
    assert.ok(page.includes('rel="canonical" href="' + url + '"'));
    assert.ok(page.includes('content="https://dailyworkflows.ai/assets/img/workflow-ai-autopilot.jpg"'));
    assert.doesNotMatch(page, /marketplace-autopilot-overview\.|Apex Auto/i);
  }
});

test('the dealer cover and shared link preview use Workflow AI artwork', async () => {
  const hero = (await source('automotive.html')).split('<main id="main">')[1].split('</section>')[0];
  assert.match(hero, /<img class="orbit-mark" src="\/assets\/img\/workflow-orbit\.svg"[^>]*alt=""/);
  assert.equal((hero.match(/<img\b/g) ?? []).length, 1);
  const mark = await source('assets/img/workflow-orbit.svg');
  assert.doesNotMatch(mark, /<(?:image|script)\b|href="(?!#)/i);
  assert.ok((await stat(new URL('../assets/img/workflow-ai-autopilot.jpg', import.meta.url))).size > 0);
});

test('the dealer story leads with listing automation, then gives Lead Pilot a separate section', async () => {
  let firstList;
  for (const file of ['index.html', 'automotive.html', 'marketplace-autopilot.html']) {
    const main = (await source(file)).split('<main id="main">')[1].split('</main>')[0];
    const hero = main.split('</section>')[0];
    assert.match(hero, /Marketplace Autopilot/);
    assert.match(hero, /Put a vehicle on your website once\. We handle the Marketplace listing, keep the price current and mark it sold when it leaves your inventory\./);
    assert.doesNotMatch(hero, /Facebook groups|selected by AI/);
    const autopilot = main.split('id="lead-pilot"')[0];
    const list = autopilot.split('<div class="feature-list">')[1].split('</section>')[0];
    const features = [...list.matchAll(/<h3>([^<]+)<\/h3><p>([^<]+)<\/p>/g)].map(m => [m[1], m[2]]);
    assert.deepEqual(features.map(([heading]) => heading), [
      'Automatic publishing', 'Automatic price updates', 'Marks vehicles sold',
      'Facebook group posting', 'Automatic renewals'
    ], file);
    firstList ??= features;
    assert.deepEqual(features, firstList, file);
    assert.match(features[3][1], /AI ranks eligible groups you’ve joined.*titles.*up to 20/);
    assert.match(list, /lower limit/);
    assert.match(list, /approval/);
    assert.doesNotMatch(hero, /CRM|Lead Pilot|shopper/i);
    assert.match(main.split('id="lead-pilot"')[0], /renewal/i);
    const [, lead] = main.split('id="lead-pilot"');
    assert.match(lead, /Lead Pilot · Included in your plan/);
    assert.match(lead, /connected, supported CRM/);
    assert.match(lead, /permission/);
  }
});

test('the dashboard leads the homepage and the three Lead Pilot examples are self-contained', async () => {
  const page = await source('index.html');
  assert.ok(page.split('</section>')[0].includes('src="/assets/img/dealer-overview.webp"'));
  const examples = page.split('<div class="sample-desk"')[1].split('</section>')[0];
  assert.doesNotMatch(examples, /<form|<script|type="submit"/);
  for (const topic of ['visit', 'trade', 'follow']) {
    assert.ok(examples.includes('for="' + topic + '"'));
    assert.ok(examples.includes('aria-controls="' + topic + '-example"'));
    assert.ok(examples.includes('id="' + topic + '-example"'));
  }
  assert.equal((examples.match(/<input [^>]*checked/g) || []).length, 1);
  assert.match(examples, /Contact still needed/);
  assert.match(examples, /Visit time still open/);
});
