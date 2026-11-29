'use strict';
document.documentElement.classList.add('js');
const previews = {
  'friend-yellow': 'Yellow friend pages: a portrait frame, favourites, drawing spaces and Would You Rather questions.',
  'friend-pink': 'Pink friend pages: a portrait frame, favourite books and games, drawing spaces and friendship questions.',
  'friend-blue': 'Blue friend pages: a portrait frame, favourite superheroes and snacks, drawings and playful questions.',
  'friend-green': 'Green friend pages: a portrait frame, favourite school activities and animals, drawings and friendship questions.',
  'about-me': 'All about me: the owner’s portrait, favourite things, happy moments and a drawing of their family.',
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
  tabs.forEach(item => {const selected = item === tab; item.setAttribute('aria-selected', String(selected)); item.tabIndex = selected ? 0 : -1;});
  previewImage.src = `assets/${tab.dataset.preview}.webp`;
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
    imageWrap.classList.remove('is-zoomed'); zoomButton.setAttribute('aria-pressed', 'false'); zoomButton.textContent = 'Zoom in'; dialog.showModal();
  });
  document.getElementById('close-preview').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  });
  dialog.addEventListener('close', () => openPreview.focus({ preventScroll: true }));
  zoomButton.addEventListener('click', () => {
    const zoomed = imageWrap.classList.toggle('is-zoomed'); zoomButton.setAttribute('aria-pressed', String(zoomed)); zoomButton.textContent = zoomed ? 'Zoom out' : 'Zoom in';
    if (!zoomed) imageWrap.scrollTo(0, 0);
  });
}
const successMessages = {waitlist: 'You’re on the list! We’ll email you when All My Friends is ready to order.', feedback: 'Thank you! Your feedback will help us finish All My Friends.'};
document.querySelectorAll('form[data-form]').forEach(form => {
  const status = document.getElementById(`${form.dataset.form}-status`);
  const button = form.querySelector('button[type="submit"]');
  const buttonText = button.textContent;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!form.reportValidity() || button.disabled) return;
    status.textContent = 'Sending…'; status.dataset.state = 'pending'; button.disabled = true; button.textContent = 'Sending…';
    try {
      const data = Object.fromEntries(new FormData(form)); delete data.redirect;
      const response = await fetch(form.action, {method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(data)});
      const result = await response.json();
      if (!response.ok || result.success !== true) throw new Error('Submission unsuccessful');
      status.dataset.state = 'success'; status.textContent = successMessages[form.dataset.form]; form.reset();
    } catch {
      status.dataset.state = 'error'; status.textContent = 'Your message could not be sent. Please try again, or use the contact link at the bottom of this page. Your answers are still here.';
    } finally {button.disabled = false; button.textContent = buttonText;}
  });
});
function showRedirectConfirmation() {
  const kind = location.hash === '#waitlist-thanks' ? 'waitlist' : location.hash === '#feedback-thanks' ? 'feedback' : null;
  if (!kind) return;
  const status = document.getElementById(`${kind}-status`); status.dataset.state = 'success'; status.textContent = successMessages[kind]; document.getElementById(kind).scrollIntoView({block:'start'});
}
showRedirectConfirmation(); window.addEventListener('hashchange', showRedirectConfirmation);
