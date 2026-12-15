'use strict';

// All submission tests use local mocks. This file never calls a network API.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { normalizeOrderConfig, applyOrderConfig, submitForm, FORM_TIMEOUT_MS, signupSource } = require('../script.js');
const now = Date.parse('2026-11-29T12:00:00Z');
const valid = {
  stage: 'preorder', checkoutUrl: 'https://buy.stripe.com/local-test-fixture',
  batchName: 'Test batch only', priceLabel: 'Test price only', deliveryLabel: 'Test delivery only',
  orderClosesAt: '2027-01-31T23:59:00Z', dispatchEstimate: 'Test estimate only', arrivalEstimate: 'Arrival test',
  termsUrl: 'https://allmyfriendsalbum.com/terms', batchTerms: 'Test minimum and refund arrangements'
};

test('published config defaults to sign-ups with no checkout or invented batch details', () => {
  const context = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../order-config.js'), 'utf8'), context);
  const config = context.ALL_MY_FRIENDS_ORDER;
  assert.equal(config.stage, 'signup');
  for (const key of Object.keys(valid).filter(key => key !== 'stage')) assert.equal(config[key], '');
  assert.equal(normalizeOrderConfig(config, now).stage, 'signup');
});

test('complete, future production HTTPS configuration enables preorders', () => {
  assert.deepEqual(normalizeOrderConfig(valid, now), valid);
  assert.equal(normalizeOrderConfig({ ...valid, batchName: '  Test batch only  ' }, now).batchName, valid.batchName);
  assert.equal(normalizeOrderConfig({ ...valid, orderClosesAt: '2027-02-01T00:59:00+01:00' }, now).stage, 'preorder');
});

test('unknown stage, absent config and every incomplete field fail closed', () => {
  for (const raw of [undefined, null, {}, { ...valid, stage: 'signup' }, { ...valid, stage: 'open' }]) {
    assert.equal(normalizeOrderConfig(raw, now).stage, 'signup');
  }
  for (const field of Object.keys(valid).filter(key => key !== 'stage')) {
    for (const value of ['', '   ', undefined, null, 123, {}]) {
      assert.equal(normalizeOrderConfig({ ...valid, [field]: value }, now).stage, 'signup', field);
    }
  }
});

test('insecure, reserved, malformed and credential-bearing checkout URLs fail closed', () => {
  const invalid = [
    'http://buy.stripe.com/path', 'javascript:alert(1)', '//buy.stripe.com/path', '/checkout',
    'https://localhost/pay', 'https://checkout.localhost/pay', 'https://127.0.0.1/pay', 'https://[::1]/pay',
    'https://example.com/pay', 'https://checkout.example.org/pay', 'https://shop.example/pay',
    'https://checkout.test/pay', 'https://checkout.invalid/pay', 'https://shop.local/pay',
    'https://user:password@buy.stripe.com/pay', 'https://buy.stripe.com:8080/pay',
    'https://-bad-host.com/pay', 'https://bad_host.com/pay', 'https://no spaces.com/pay',
    'https://singlelabel/pay', 'https://buy.stripe.com./pay'
  ];
  for (const checkoutUrl of invalid) assert.equal(normalizeOrderConfig({ ...valid, checkoutUrl }, now).stage, 'signup', checkoutUrl);
});

test('expired, zone-less and impossible dates fail closed', () => {
  for (const orderClosesAt of [
    '2026-11-29T12:00:00Z', '2025-01-01T00:00:00Z', '2027-01-31T23:59:00',
    '2027-02-30T12:00:00Z', '2027-13-01T12:00:00Z', '2027-01-01T24:00:00Z',
    '2027-01-01T12:60:00Z', '2027-01-01T12:00:60Z', '2027-01-01T12:00:00+24:00',
    'next Friday', '2027-01-31'
  ]) assert.equal(normalizeOrderConfig({ ...valid, orderClosesAt }, now).stage, 'signup', orderClosesAt);
});

class NodeMock {
  constructor(dataset = {}) { this.dataset = dataset; this.textContent = ''; this.attributes = {}; this.hidden = true; }
  set innerHTML(_) { throw new Error('Unsafe HTML write'); }
  setAttribute(key, value) { this.attributes[key] = value; }
  removeAttribute(key) { delete this.attributes[key]; }
}
function orderDOM() {
  const ids = Object.fromEntries(['next-print-run', 'order-checkout', 'availability', 'ordering-answer', 'signup-intro', 'hero-order', 'order-terms'].map(id => [id, new NodeMock()]));
  const ctas = [new NodeMock(), new NodeMock()];
  const details = ['batchName', 'priceLabel', 'deliveryLabel', 'orderClosesAt', 'dispatchEstimate', 'arrivalEstimate', 'batchTerms'].map(orderDetail => new NodeMock({ orderDetail }));
  return { ids, ctas, details, getElementById: id => ids[id], querySelectorAll: selector => selector === '[data-order-cta]' ? ctas : details };
}

test('sign-up state has no payment href, and valid state renders plain text and coherent copy', () => {
  const root = orderDOM();
  applyOrderConfig({}, root, now);
  assert.equal(root.ids['next-print-run'].hidden, true);
  assert.equal(root.ids['order-checkout'].attributes.href, undefined);
  assert.ok(root.ctas.every(node => node.attributes.href === '#waitlist'));
  const unsafeText = '<img src=x onerror="throw new Error()"> & <script>bad()</script>';
  applyOrderConfig({ ...valid, batchName: unsafeText, priceLabel: unsafeText, deliveryLabel: unsafeText, dispatchEstimate: unsafeText, arrivalEstimate: unsafeText, batchTerms: unsafeText }, root, now);
  assert.equal(root.ids['next-print-run'].hidden, false);
  assert.equal(root.ids['order-checkout'].attributes.href, valid.checkoutUrl);
  assert.ok(root.ctas.every(node => node.textContent === 'Preorder now' && node.attributes.href === '#next-print-run'));
  for (const node of root.details.filter(node => node.dataset.orderDetail !== 'orderClosesAt')) assert.equal(node.textContent, unsafeText);
  assert.match(root.details[3].textContent, /31 January 2027/);
  assert.match(root.details[3].textContent, /GMT/);
  assert.ok(root.ids.availability.textContent.includes(unsafeText));
  assert.match(root.ids['ordering-answer'].textContent, /Preorders are open/);
  assert.match(root.ids['signup-intro'].textContent, /updates/);
  assert.equal(root.ids['hero-order'].hidden, false);
  assert.equal(root.ids['order-terms'].attributes.href, valid.termsUrl);
});

test('expired or invalid state removes previously enabled payment links and details', () => {
  const root = orderDOM();
  applyOrderConfig(valid, root, now);
  applyOrderConfig(valid, root, Date.parse(valid.orderClosesAt));
  assert.equal(root.ids['next-print-run'].hidden, true);
  assert.equal(root.ids['order-checkout'].attributes.href, undefined);
  assert.ok(root.ctas.every(node => node.attributes.href === '#waitlist' && node.textContent === 'Join the list'));
  assert.ok(root.details.every(node => node.textContent === ''));
  assert.match(root.ids.availability.textContent, /aiming for £20/);
  assert.match(root.ids['signup-intro'].textContent, /when orders open/);
  assert.equal(root.ids['hero-order'].hidden, true);
  assert.equal(root.ids['order-terms'].attributes.href, undefined);
});

function formFixture(kind = 'waitlist') {
  const values = { name: 'Adult test fixture', email: 'adult@fixture.invalid', redirect: 'https://allmyfriendsalbum.com/#waitlist-thanks', access_key: 'local-fixture-only', subject: 'Local test', botcheck: '' };
  const button = { disabled: false, textContent: 'Join the list' };
  const status = { dataset: {}, textContent: '' };
  const timers = { callback: null, cancelled: null, delay: null };
  const form = {
    dataset: { form: kind }, action: 'https://api.web3forms.com/submit', values, resets: 0,
    reportValidity: () => true,
    querySelector: () => button,
    reset() { this.resets++; this.values = {}; }
  };
  const deps = {
    makeFormData: current => Object.entries(current.values),
    setTimeout(callback, delay) { timers.callback = callback; timers.delay = delay; return 42; },
    clearTimeout(id) { timers.cancelled = id; }
  };
  return { form, button, status, timers, deps };
}
const response = (ok, success) => ({ ok, json: async () => ({ success }) });

test('HTTP OK plus literal provider success resets form and excludes redirect from JSON', async () => {
  const fixture = formFixture();
  let request;
  await submitForm(fixture.form, fixture.status, { ...fixture.deps, fetch: async (url, options) => { request = { url, options }; return response(true, true); } });
  assert.equal(fixture.status.dataset.state, 'success');
  assert.match(fixture.status.textContent, /orders open with the price and delivery dates/);
  assert.equal(fixture.form.resets, 1);
  assert.equal(fixture.button.disabled, false);
  assert.equal(fixture.button.textContent, 'Join the list');
  assert.equal(fixture.timers.delay, FORM_TIMEOUT_MS);
  assert.equal(fixture.timers.cancelled, 42);
  assert.equal(request.url, fixture.form.action);
  const payload = JSON.parse(request.options.body);
  assert.equal('redirect' in payload, false);
  assert.equal(payload.access_key, 'local-fixture-only');
  assert.equal(payload.name, 'Adult test fixture');
  assert.equal(request.options.signal.aborted, false);
});

for (const [name, fetchMock] of [
  ['HTTP error despite success body', async () => response(false, true)],
  ['provider false', async () => response(true, false)],
  ['string success', async () => response(true, 'true')],
  ['missing success', async () => ({ ok: true, json: async () => ({}) })],
  ['null response body', async () => ({ ok: true, json: async () => null })],
  ['malformed JSON', async () => ({ ok: true, json: async () => { throw new SyntaxError('fixture'); } })],
  ['network failure', async () => { throw new Error('fixture network failure'); }]
]) {
  test(`${name} retains inputs, reports uncertainty, clears timeout and reenables submit`, async () => {
    const fixture = formFixture();
    const before = { ...fixture.form.values };
    await submitForm(fixture.form, fixture.status, { ...fixture.deps, fetch: fetchMock });
    assert.equal(fixture.status.dataset.state, 'error');
    assert.match(fixture.status.textContent, /could not confirm/);
    assert.match(fixture.status.textContent, /may still have reached us/);
    assert.match(fixture.status.textContent, /retry/);
    assert.equal(fixture.form.resets, 0);
    assert.deepEqual(fixture.form.values, before);
    assert.equal(fixture.button.disabled, false);
    assert.equal(fixture.button.textContent, 'Join the list');
    assert.equal(fixture.timers.cancelled, 42);
  });
}

for (const hangAt of ['fetch', 'JSON body']) {
  test(`15-second timeout at ${hangAt} aborts, retains inputs and reenables submit`, async () => {
    const fixture = formFixture();
    const before = { ...fixture.form.values };
    let signal;
    const pending = submitForm(fixture.form, fixture.status, { ...fixture.deps, fetch: async (url, options) => {
      signal = options.signal;
      if (hangAt === 'fetch') return new Promise(() => {});
      return { ok: true, json: () => new Promise(() => {}) };
    } });
    assert.equal(fixture.button.disabled, true);
    assert.equal(fixture.timers.delay, 15000);
    fixture.timers.callback();
    await pending;
    assert.equal(signal.aborted, true);
    assert.equal(fixture.status.dataset.state, 'error');
    assert.equal(fixture.form.resets, 0);
    assert.deepEqual(fixture.form.values, before);
    assert.equal(fixture.button.disabled, false);
    assert.equal(fixture.timers.cancelled, 42);
  });
}

test('feedback uses its own success message, and duplicate/invalid submits do not fetch', async () => {
  const fixture = formFixture('feedback');
  await submitForm(fixture.form, fixture.status, { ...fixture.deps, fetch: async () => response(true, true) });
  assert.equal(fixture.status.dataset.state, 'success');
  assert.match(fixture.status.textContent, /feedback/);
  for (const disabled of [false, true]) {
    const other = formFixture();
    other.button.disabled = disabled;
    other.form.reportValidity = () => false;
    await submitForm(other.form, other.status, { ...other.deps, fetch: () => { throw new Error('Must not fetch'); } });
    assert.equal(other.status.textContent, '');
    assert.equal(other.timers.callback, null);
  }
});

test('preorder waitlist success describes current updates and expiry restores future-order message', async () => {
  for (const [clock, expected] of [[now, /next print-run updates, including price and delivery details/], [Date.parse(valid.orderClosesAt), /when orders open/]]) {
    const fixture = formFixture();
    await submitForm(fixture.form, fixture.status, { ...fixture.deps, orderConfig: valid, now: clock, fetch: async () => response(true, true) });
    assert.equal(fixture.status.dataset.state, 'success');
    assert.match(fixture.status.textContent, expected);
  }
});

test('pending submission prevents duplicates and late success after timeout never resets inputs', async () => {
  const fixture = formFixture();
  let finishRequest;
  let calls = 0;
  const fetch = () => { calls++; return new Promise(resolve => { finishRequest = resolve; }); };
  const pending = submitForm(fixture.form, fixture.status, { ...fixture.deps, fetch });
  await submitForm(fixture.form, fixture.status, { ...fixture.deps, fetch });
  assert.equal(calls, 1);
  fixture.timers.callback();
  await pending;
  finishRequest(response(true, true));
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(fixture.status.dataset.state, 'error');
  assert.equal(fixture.form.resets, 0);
  assert.equal(fixture.form.values.name, 'Adult test fixture');
});

test('HTML defaults remain accessible and URL hashes contain only neutral return notes', () => {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  assert.match(html, /id="next-print-run"[^>]*hidden/);
  assert.match(html, /id="order-checkout">/);
  assert.match(html, /id="waitlist-thanks"[^>]*>[^<]*cannot confirm your submission/);
  assert.match(html, /id="feedback-thanks"[^>]*>[^<]*cannot confirm your submission/);
  assert.match(html, /aria-describedby="waitlist-note waitlist-status"/);
  assert.match(html, /aria-describedby="feedback-note feedback-status"/);
  assert.equal((html.match(/action="https:\/\/api.web3forms.com\/submit"/g) || []).length, 2);
  assert.equal((html.match(/name="botcheck"/g) || []).length, 2);
  assert.match(html, /https:\/\/allmyfriendsalbum.com\/#waitlist-thanks/);
  assert.match(html, /https:\/\/allmyfriendsalbum.com\/#feedback-thanks/);
  assert.doesNotMatch(html, /64 (?:pages|colour)|six pages|26 unique/i);
  assert.match(html, /src="order-config.js\?v=84a" defer><\/script><script src="script.js\?v=84a" defer>/);
  for (const asset of [...html.matchAll(/(?:src|href)="(assets\/[^"?]+)"/g)].map(match => match[1])) {
    assert.ok(fs.existsSync(path.join(__dirname, '..', asset)), asset);
  }
});

test('checkout needs both published terms and a non-test hosted payment link', () => {
  for (const update of [
    { termsUrl: 'http://allmyfriendsalbum.com/terms' },
    { termsUrl: 'javascript:alert(0)' },
    { termsUrl: 'https://localhost/private' },
    { checkoutUrl: 'https://buy.stripe.com/test_fixture' },
    { checkoutUrl: 'https://buy.stripe.com/' }
  ]) assert.equal(normalizeOrderConfig({ ...valid, ...update }, now).stage, 'signup');
});

test('only recognised source codes reach the form, never arbitrary URL contents', () => {
  for (const tag of ['parent','printable','school','pta','whatsapp','instagram','email']) {
    assert.equal(signupSource('?via=' + tag + '&private=abc'), tag);
  }
  for (const query of ['', '?via=a@b.org', '?via=<br>', '?utm_source=other', '?via=PTA']) {
    assert.equal(signupSource(query), 'website');
  }
});

test('all seven current gallery assets and downloadable pages are present', () => {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const srcs = Array.from(html.matchAll(/data-preview="([^"]+)"/g), m => m[1]);
  assert.equal(new Set(srcs).size, 7);
  for (const name of srcs) {
    assert.ok(fs.statSync(path.join(__dirname, '../assets', name + '-84.webp')).size > 10000);
  }
  assert.match(html, /84 illustrated pages/);
  assert.match(html, /28 friends/);
  assert.doesNotMatch(html, /(?:80[- ](?:illustrated |interior )?page|26 (?:friends|complete)|170 gsm|[-]v4\.webp|deliver.{0,12}7 days|yellow friends)/i);
  assert.match(html, /href="assets\/all-my-friends-try-it.pdf"/);
  assert.match(html, /"isbn":"9781065644002"/);
  assert.match(html, /name="email"[^>]+required/);
  assert.doesNotMatch(html, /id="wl-name"|name="name"/);
});
