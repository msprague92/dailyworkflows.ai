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
    assert.ok(page.includes('content="https://dailyworkflows.ai/assets/img/workflow-ai-dealers.jpg"'));
    assert.doesNotMatch(page, /marketplace-autopilot-overview\.|Apex Auto/i);
  }
});
