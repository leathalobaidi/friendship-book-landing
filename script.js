'use strict';

const SIGNUP_AVAILABILITY = 'We’re aiming for £20 including UK delivery.';
const SIGNUP_ANSWER = 'We’re collecting sign-ups for the next UK print run. Join the list and we’ll email you the price, postage and expected arrival dates before you pay. Joining the list doesn’t reserve a copy.';
const SIGNUP_LABEL = 'Email me when orders open';
const FORM_TIMEOUT_MS = 15000;
const successMessages = {
  waitlist: 'You’re on the list! We’ll email you when orders open with the price and delivery dates.',
  feedback: 'Thank you! Your feedback will help us make All My Friends even better.'
};

function isFutureTimestamp(value, now) {
  const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|([+-])(\d{2}):(\d{2}))$/.exec(value);
  if (!parts) return false;
  const [, year, month, day, hour, minute, second, zone, , zoneHour, zoneMinute] = parts;
  const daysInMonth = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();
  if (+month < 1 || +month > 12 || +day < 1 || +day > daysInMonth || +hour > 23 || +minute > 59 || +second > 59) return false;
  if (zone !== 'Z' && (+zoneHour > 23 || +zoneMinute > 59)) return false;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && timestamp > now;
}

function validPublicLink(value) {
  let url;
  try { url = new URL(value); } catch { return false; }
  const host = url.hostname.toLowerCase();
  const labels = host.split('.');
  const reserved = new Set(['localhost', 'local', 'example', 'test', 'invalid']);
  return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
    host.length <= 253 && labels.length >= 2 && !/^[\d.]+$/.test(host) &&
    labels.every(label => !reserved.has(label) && /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
}

function normalizeOrderConfig(raw, now = Date.now()) {
  const signup = { stage: 'signup' };
  if (raw?.stage !== 'preorder') return signup;
  const config = { stage: 'preorder' };
  for (const field of ['checkoutUrl', 'termsUrl', 'batchName', 'priceLabel', 'deliveryLabel', 'orderClosesAt', 'dispatchEstimate', 'arrivalEstimate', 'batchTerms']) {
    if (typeof raw[field] !== 'string' || !raw[field].trim()) return signup;
    config[field] = raw[field].trim();
  }
  if (!validPublicLink(config.checkoutUrl) || !validPublicLink(config.termsUrl) ||
      !isFutureTimestamp(config.orderClosesAt, now)) return signup;
  const url = new URL(config.checkoutUrl);
  if (url.pathname === '/' || /^\/test_/i.test(url.pathname)) return signup;
  config.checkoutUrl = url.href;
  return config;
}

function applyOrderConfig(raw, root, now = Date.now()) {
  const config = normalizeOrderConfig(raw, now);
  const open = config.stage === 'preorder';
  const id = name => root.getElementById(name);
  const closingLabel = open ? new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
    timeZone: 'Europe/London', timeZoneName: 'short'
  }).format(new Date(config.orderClosesAt)) : '';
  root.querySelectorAll('[data-order-detail]').forEach(node => {
    const key = node.dataset.orderDetail;
    node.textContent = key === 'orderClosesAt' ? closingLabel : config[key] || '';
  });
  for (const [link, url] of [['order-checkout', config.checkoutUrl], ['order-terms', config.termsUrl]]) {
    if (open) id(link).setAttribute('href', url);
    else id(link).removeAttribute('href');
  }
  // Always show price, arrival, terms and deadline before leaving for payment.
  root.querySelectorAll('[data-order-cta]').forEach(link => {
    link.textContent = open ? 'Preorder now' : 'Join the list';
    link.setAttribute('href', open ? '#next-print-run' : '#waitlist');
  });
  id('next-print-run').hidden = !open;
  id('hero-order').hidden = !open;
  id('availability').textContent = open ? [config.priceLabel, config.deliveryLabel, 'Expected ' + config.arrivalEstimate].join(' · ') : SIGNUP_AVAILABILITY;
  id('ordering-answer').textContent = open ? 'Preorders are open. Review the price, order deadline and expected arrival date above before paying for this print run.' : SIGNUP_ANSWER;
  id('signup-intro').textContent = open ? 'Prefer email updates about this run?' : SIGNUP_LABEL;
  return config;
}

async function submitForm(form, status, dependencies = {}) {
  const button = form.querySelector('button[type="submit"]');
  if (button.disabled || !form.reportValidity()) return;
  const fetcher = dependencies.fetch || globalThis.fetch;
  const makeFormData = dependencies.makeFormData || (currentForm => new FormData(currentForm));
  const schedule = dependencies.setTimeout || globalThis.setTimeout;
  const cancel = dependencies.clearTimeout || globalThis.clearTimeout;
  const Controller = dependencies.AbortController || globalThis.AbortController;
  const controller = new Controller();
  const buttonText = button.textContent;
  let timeout;
  status.textContent = 'Sending…'; status.dataset.state = 'pending';
  button.disabled = true; button.textContent = 'Sending…';
  try {
    const data = Object.fromEntries(makeFormData(form));
    delete data.redirect;
    const deadline = new Promise((resolve, reject) => {
      timeout = schedule(() => {
        controller.abort();
        reject(new Error('Submission confirmation timed out'));
      }, FORM_TIMEOUT_MS);
    });
    const result = await Promise.race([
      (async () => {
        const response = await fetcher(form.action, {
          method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(data), signal: controller.signal
        });
        const body = await response.json();
        if (!response.ok || !body || body.success !== true) throw new Error('Submission not confirmed');
        return body;
      })(),
      deadline
    ]);
    if (result.success === true) {
      const order = normalizeOrderConfig(dependencies.orderConfig || globalThis.ALL_MY_FRIENDS_ORDER, dependencies.now === undefined ? Date.now() : dependencies.now);
      status.dataset.state = 'success';
      status.textContent = form.dataset.form === 'waitlist' && order.stage === 'preorder'
        ? 'Thank you! We’ll email you next print-run updates, including price and delivery details.'
        : successMessages[form.dataset.form];
      form.reset();
    }
  } catch {
    status.dataset.state = 'error';
    status.textContent = 'We could not confirm your submission. It may still have reached us. Your details are still here. Please retry or contact Leath below.';
  } finally {
    cancel(timeout);
    button.disabled = false; button.textContent = buttonText;
  }
}

function initGallery() {
  const previews = {
    'friend-yellow': 'Yellow layout with a self-portrait, favourite things, a dinosaur or unicorn choice and a message.',
    'friend-purple': 'Purple layout with favourite games and books, a pirate or astronaut choice and a message.',
    'friend-blue': 'Blue layout with a portrait, favourite snacks and choices about superpowers.',
    'friend-green': 'Green layout with favourite activities, a secret island choice and space for a message.',
    'about-me': 'About me pages with a portrait, favourite colours, season, feelings and a height chart.',
    'school': 'A school timetable and space to imagine new lessons, a secret door and a dream playground.',
    'birthday-calendar': 'The twelve months of the birthday calendar with space to write names and birthdays.'
  };
  const tabs = [...document.querySelectorAll('[data-preview]')];
  const previewImage = document.getElementById('preview-image');
  const previewCaption = document.getElementById('preview-caption');
  const previewPanel = document.getElementById('page-preview');
  const openPreview = document.getElementById('open-preview');
  const dialog = document.getElementById('preview-dialog');
  const dialogImage = document.getElementById('dialog-image');
  const dialogTitle = document.getElementById('dialog-title');
  const zoomButton = document.getElementById('zoom-preview');
  const imageWrap = document.querySelector('.dialog-image-wrap');
  function selectPreview(tab) {
    tabs.forEach(item => { const selected = item === tab; item.setAttribute('aria-selected', String(selected)); item.tabIndex = selected ? 0 : -1; });
    previewImage.src = `assets/${tab.dataset.preview}-84.webp`;
    previewImage.alt = previews[tab.dataset.preview];
    previewCaption.textContent = tab.dataset.label;
    previewPanel.setAttribute('aria-labelledby', tab.id);
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectPreview(tab));
    tab.addEventListener('keydown', event => {
      let next;
      if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
      if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = tabs.length - 1;
      if (next === undefined) return;
      event.preventDefault(); selectPreview(tabs[next]); tabs[next].focus();
    });
  });
  if (typeof dialog.showModal === 'function') {
    openPreview.hidden = false;
    previewImage.addEventListener("click", () => openPreview.click());
    openPreview.addEventListener('click', () => {
      dialogImage.src = previewImage.src; dialogImage.alt = previewImage.alt; dialogTitle.textContent = previewCaption.textContent;
      imageWrap.classList.remove('is-zoomed'); zoomButton.setAttribute('aria-pressed', 'false'); zoomButton.textContent = 'Zoom in';
      imageWrap.scrollTo(0, 0); dialog.showModal();
    });
    document.getElementById('close-preview').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const bounds = dialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
    });
    dialog.addEventListener('close', () => openPreview.focus({ preventScroll: true }));
    zoomButton.addEventListener('click', () => {
      const zoomed = imageWrap.classList.toggle('is-zoomed');
      zoomButton.setAttribute('aria-pressed', String(zoomed)); zoomButton.textContent = zoomed ? 'Zoom out' : 'Zoom in';
      if (zoomed) imageWrap.focus({ preventScroll: true });
      else imageWrap.scrollTo(0, 0);
    });
  }
}

function signupSource(query) {
  const ref = new URLSearchParams(query).get('via');
  return ['parent', 'printable', 'pta', 'school', 'whatsapp', 'instagram', 'email'].includes(ref) ? ref : 'website';
}

function initSharing() {
  const share = document.getElementById('share-pages');
  const mail = document.getElementById('share-mail');
  const status = document.getElementById('share-status');
  const url = 'https://allmyfriendsalbum.com/?via=parent#try';
  if (!navigator.share && !navigator.clipboard?.writeText) return;
  mail.hidden = true;
  share.hidden = false;
  if (!navigator.share) share.textContent = 'Copy a link for another parent';
  share.addEventListener('click', async () => {
    status.textContent = '';
    if (navigator.share) {
      try {
        await navigator.share({ title: 'All My Friends', text: 'Two free friendship pages for the kids to try together.', url });
        return;
      } catch (error) { if (error.name === 'AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(url);
      status.textContent = 'Link copied. Share the blank pages with a friend.';
    } catch {
      status.textContent = url;
      mail.hidden = false;
    }
  });
}

function initPage() {
  document.documentElement.classList.add('js');
  initGallery();
  initSharing();
  const email = document.getElementById('wl-email');
  const source = document.querySelector('#waitlistForm input[name="source"]');
  source.value = signupSource(location.search);
  const refresh = () => applyOrderConfig(globalThis.ALL_MY_FRIENDS_ORDER, document);
  let expiryTimer;
  function refreshOrders() {
    clearTimeout(expiryTimer);
    const config = refresh();
    if (config.stage === 'preorder') {
      const remaining = Date.parse(config.orderClosesAt) - Date.now();
      expiryTimer = setTimeout(refreshOrders, Math.max(1, Math.min(remaining, 2147483647)));
    }
  }
  refreshOrders();
  window.addEventListener('pageshow', refreshOrders);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshOrders(); });
  document.getElementById('order-checkout').addEventListener('click', event => {
    if (normalizeOrderConfig(globalThis.ALL_MY_FRIENDS_ORDER).stage !== 'preorder') {
      event.preventDefault();
      refreshOrders();
      email.focus();
    }
  });
  document.querySelectorAll('[data-order-cta]').forEach(link => link.addEventListener('click', () => {
    if (link.getAttribute('href') === '#waitlist') email.focus({ preventScroll: true });
  }));
  function revealDetails() {
    if (['#privacy', '#feedback'].includes(location.hash)) document.getElementById(location.hash.slice(1)).open = true;
  }
  revealDetails();
  window.addEventListener('hashchange', revealDetails);
  document.querySelectorAll('form[data-form]').forEach(form => {
    const status = document.getElementById(form.dataset.form + '-status');
    form.addEventListener('submit', async event => {
      event.preventDefault();
      await submitForm(form, status);
      if (form.dataset.form === 'waitlist') {
        document.getElementById('signup-bonus').textContent = status.dataset.state === 'success'
          ? 'Get your two free pages' : 'Try two free pages with a friend';
        source.value = signupSource(location.search);
      }
    });
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { normalizeOrderConfig, applyOrderConfig, submitForm, FORM_TIMEOUT_MS, signupSource };
}
if (typeof document !== 'undefined') initPage();
