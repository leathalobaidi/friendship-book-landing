'use strict';

const SIGNUP_AVAILABILITY = 'Sign-ups are open. Price and delivery details will arrive when ordering opens.';
const SIGNUP_ANSWER = 'Sign-ups are open for the next print run. Join the list above and we’ll email you when orders open, with the price, delivery details and batch dates. No payment is taken when you join.';
const signupProcessCopy = {
  'signup-intro': 'Join the list for the next All My Friends print run. No payment now, just a note when orders open with price and delivery details.',
  'parent-order-title': 'Order when the batch opens.',
  'parent-order-copy': 'We’ll share the price and delivery details so you can decide.',
  'parent-dispatch-copy': 'Books will be printed in a batch and sent out afterwards. Dates will be shared when ordering opens.'
};
const preorderProcessCopy = {
  'signup-intro': 'Prefer to hear more first? Join the list for next print-run updates, including price and delivery details. No payment is taken when you sign up.',
  'parent-order-title': 'Order this batch online.',
  'parent-order-copy': 'Review the price and delivery details above, then order through our hosted checkout.',
  'parent-dispatch-copy': 'Books will be printed in a batch and sent out afterwards. See the order closing date and estimated dispatch details above.'
};
const FORM_TIMEOUT_MS = 15000;
const successMessages = {
  waitlist: 'Thank you! We’ll email you when next print-run orders open, with price and delivery details.',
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

function normalizeOrderConfig(raw, now = Date.now()) {
  const signup = { stage: 'signup' };
  if (!raw || raw.stage !== 'preorder') return signup;
  const config = { stage: 'preorder' };
  for (const field of ['checkoutUrl', 'batchName', 'priceLabel', 'deliveryLabel', 'orderClosesAt', 'dispatchEstimate']) {
    if (typeof raw[field] !== 'string' || !raw[field].trim()) return signup;
    config[field] = raw[field].trim();
  }
  let url;
  try { url = new URL(config.checkoutUrl); } catch { return signup; }
  const host = url.hostname.toLowerCase();
  const labels = host.split('.');
  const reserved = new Set(['localhost', 'local', 'example', 'test', 'invalid']);
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443') || host.length > 253 || labels.length < 2 || labels.some(label => reserved.has(label) || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) || /^[\d.]+$/.test(host)) return signup;
  if (!isFutureTimestamp(config.orderClosesAt, now)) return signup;
  config.checkoutUrl = url.href;
  return config;
}

function applyOrderConfig(raw, root, now = Date.now()) {
  const config = normalizeOrderConfig(raw, now);
  const section = root.getElementById('next-print-run');
  const checkout = root.getElementById('order-checkout');
  const ctas = root.querySelectorAll('[data-order-cta]');
  // Restore a complete sign-up state first, including when a batch expires.
  section.hidden = true;
  checkout.removeAttribute('href');
  root.querySelectorAll('[data-order-detail]').forEach(node => { node.textContent = ''; });
  ctas.forEach(link => { link.textContent = 'Join the next print run'; link.setAttribute('href', '#waitlist'); });
  root.getElementById('availability').textContent = SIGNUP_AVAILABILITY;
  root.getElementById('ordering-answer').textContent = SIGNUP_ANSWER;
  Object.entries(signupProcessCopy).forEach(([id, copy]) => { root.getElementById(id).textContent = copy; });
  if (config.stage !== 'preorder') return config;
  const closingLabel = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
    timeZone: 'Europe/London', timeZoneName: 'short'
  }).format(new Date(config.orderClosesAt));
  root.querySelectorAll('[data-order-detail]').forEach(node => {
    node.textContent = node.dataset.orderDetail === 'orderClosesAt' ? closingLabel : config[node.dataset.orderDetail];
  });
  checkout.setAttribute('href', config.checkoutUrl);
  ctas.forEach(link => { link.textContent = 'Preorder the next print run'; link.setAttribute('href', config.checkoutUrl); });
  root.getElementById('availability').textContent = 'Preorders are open for the next print run. See the batch, price and delivery details below.';
  root.getElementById('ordering-answer').textContent = 'Preorders are open for the next print run. Review the batch, price, delivery and estimated dispatch details above, then order through our hosted checkout. You can also join the list for updates.';
  Object.entries(preorderProcessCopy).forEach(([id, copy]) => { root.getElementById(id).textContent = copy; });
  section.hidden = false;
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
    status.textContent = 'We could not confirm your submission. It may still have reached us. Your answers are still here: you can retry, or use the contact link at the bottom of this page.';
  } finally {
    cancel(timeout);
    button.disabled = false; button.textContent = buttonText;
  }
}

function initGallery() {
  const previews = {
    'friend-yellow': 'Yellow friend pages: a portrait, favourite things, This or that choices, shared memories and drawing spaces.',
    'friend-pink': 'Pink friend pages: a portrait, favourite things, This or that choices, shared memories and drawing spaces.',
    'friend-blue': 'Blue friend pages: a portrait, favourite things, This or that choices, shared memories and drawing spaces.',
    'friend-green': 'Green friend pages: a portrait, favourite things, This or that choices, shared memories and drawing spaces.',
    'about-me': 'All about me: the owner’s portrait, height, favourite colours and season, feelings and habits.',
    'birthday-calendar': 'The twelve months of the birthday calendar, with space for friends’ names and birthdays.'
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
    previewImage.src = `assets/${tab.dataset.preview}-v4.webp`;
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

function initPage() {
  document.documentElement.classList.add('js');
  initGallery();
  function refreshOrders() {
    const config = applyOrderConfig(globalThis.ALL_MY_FRIENDS_ORDER, document);
    if (config.stage === 'preorder') {
      // Recheck before the deadline, also supporting dates beyond timer limits.
      const remaining = Date.parse(config.orderClosesAt) - Date.now();
      setTimeout(refreshOrders, Math.max(1, Math.min(remaining, 2147483647)));
    }
  }
  refreshOrders();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) applyOrderConfig(globalThis.ALL_MY_FRIENDS_ORDER, document); });
  document.querySelectorAll('form[data-form]').forEach(form => {
    const status = document.getElementById(`${form.dataset.form}-status`);
    form.addEventListener('submit', event => { event.preventDefault(); submitForm(form, status); });
  });
  // URL hashes only target static, neutral return notes; they never confirm a submission.
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { normalizeOrderConfig, applyOrderConfig, submitForm, FORM_TIMEOUT_MS };
}
if (typeof document !== 'undefined') initPage();
