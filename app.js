import {
  loadState,
  saveState,
  resetState,
  createDefaultState,
  mergeState,
  getMeter,
  enabledMeters,
  digitsOnly,
  formatReading,
  formatPeValue,
  validateReading,
  monthLabelCap,
  formatDate,
  formatDateTime,
  deadlineInfo,
  submissionsForMonth,
  addSubmission,
  isSameMonth,
  STORAGE_KEY,
} from './lib/state.js';
import { recognizeImage, warmUpOcr, describeProgress } from './lib/ocr.js';
import {
  lookupMeasureForm,
  submitAndVerify,
  verifyReadings,
  PE_FORM_URL,
} from './lib/permenergosbyt.js';
import {
  buildWaterEmail,
  openMailto,
  shareWaterEmailWithPhotos,
  copyText,
  peClipboardText,
  isValidEmail,
} from './lib/email.js';

const ICONS = {
  water: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3S6 9.2 6 14a6 6 0 0 0 12 0c0-4.8-6-11-6-11Z"/><path d="M9.5 14.5a2.6 2.6 0 0 0 2.5 2.5"/></svg>`,
  bolt: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 4.5 14H10l-1 8 9.5-12H13l0-8Z"/></svg>`,
  camera: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l1.4-2h7.2L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="3.3"/></svg>`,
  gallery: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m5 17 4.5-4.5 3 3 2.5-2.5 4 4"/></svg>`,
  refresh: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>`,
  external: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6"/><path d="m20 4-8 8"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/></svg>`,
  copy: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>`,
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.2 4.2L19 7"/></svg>`,
  alert: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2.8 20h18.4L12 3Z"/><path d="M12 9v5"/><path d="M12 17.2v.1"/></svg>`,
};

const BUILD = '1.0.0+2026-12-06.6';
const DEMO = new URLSearchParams(location.search).get('demo') === '1';
const DEMO_KEY = 'counter.demo.state.v1';
const STATE_KEY = DEMO ? DEMO_KEY : STORAGE_KEY;
const el = {};
let state = loadState(STATE_KEY);

if (DEMO) {
  let changed = false;
  if (!state.settings.tszhEmail) {
    state.settings.tszhEmail = 'demo@example.invalid';
    changed = true;
  }
  if (!state.settings.peAccount) {
    state.settings.peAccount = '0000000000';
    changed = true;
  }
  if (!state.settings.apartment) {
    state.settings.apartment = '0';
    changed = true;
  }
  if (!state.settings.name) {
    state.settings.name = 'Тест';
    changed = true;
  }
  for (const meter of state.meters.filter((item) => item.group === 'electricity')) {
    if (meter.lastValue == null) {
      meter.lastValue = meter.tariff === 'T1' ? 11893 : 496;
      changed = true;
    }
  }
  for (const meter of state.meters) {
    if (meter.maxMonthly < 100000) {
      meter.maxMonthly = 100000;
      changed = true;
    }
  }
  if (changed) saveState(state, STATE_KEY);
}

const peLookupFn = DEMO ? demoLookupMeasureForm : lookupMeasureForm;
const peSubmitFn = DEMO ? demoSubmitAndVerify : submitAndVerify;
const peVerifyFn = DEMO ? demoVerifyReadings : verifyReadings;
const photos = new Map();
const photoJobs = new Map();
let pendingPhoto = null;
let reviewState = null;
let toastTimer = null;
let deferredInstallPrompt = null;
let swRefreshing = false;
let cropState = null;
let cropBusy = false;
let cropDrag = null;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => {
    switch (character) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      case "'": return '&#39;';
      default: return character;
    }
  });
}

function icon(name) {
  return ICONS[name] || '';
}

function cacheElements() {
  el.headerSubtitle = document.getElementById('headerSubtitle');
  el.demoBanner = document.getElementById('demoBanner');
  el.settingsBtn = document.getElementById('settingsBtn');
  el.statusCard = document.getElementById('statusCard');
  el.waterMeters = document.getElementById('waterMeters');
  el.electricMeters = document.getElementById('electricMeters');
  el.waterHint = document.getElementById('waterHint');
  el.electricHint = document.getElementById('electricHint');
  el.historyList = document.getElementById('historyList');
  el.reviewBtn = document.getElementById('reviewBtn');
  el.cameraInput = document.getElementById('cameraInput');
  el.galleryInput = document.getElementById('galleryInput');
  el.toast = document.getElementById('toast');
  el.photoViewer = document.getElementById('photoViewer');
  el.photoViewerImg = document.getElementById('photoViewerImg');
  el.cropModal = document.getElementById('cropModal');
  el.cropTitle = document.getElementById('cropTitle');
  el.cropViewport = document.getElementById('cropViewport');
  el.cropCanvas = document.getElementById('cropCanvas');
  el.cropFrame = document.getElementById('cropFrame');
  el.cropGrid = document.getElementById('cropGrid');
  el.cropHelp = document.getElementById('cropHelp');
  el.cropRotateBtn = document.getElementById('cropRotateBtn');
  el.cropZoomOutBtn = document.getElementById('cropZoomOutBtn');
  el.cropZoomInBtn = document.getElementById('cropZoomInBtn');
  el.cropOcrBtn = document.getElementById('cropOcrBtn');
  el.cropManualBtn = document.getElementById('cropManualBtn');
  el.cropCancelBtn = document.getElementById('cropCancelBtn');
  el.reviewModal = document.getElementById('reviewModal');
  el.reviewContent = document.getElementById('reviewContent');
  el.settingsModal = document.getElementById('settingsModal');
  el.settingsForm = document.getElementById('settingsForm');
  el.settingsVersion = document.getElementById('settingsVersion');
  el.setApartment = document.getElementById('setApartment');
  el.setName = document.getElementById('setName');
  el.setTszhEmail = document.getElementById('setTszhEmail');
  el.setEmailSubject = document.getElementById('setEmailSubject');
  el.setEmailHeader = document.getElementById('setEmailHeader');
  el.setEmailFooter = document.getElementById('setEmailFooter');
  el.setPeAccount = document.getElementById('setPeAccount');
  el.peLookupBtn = document.getElementById('peLookupBtn');
  el.peLookupResult = document.getElementById('peLookupResult');
  el.meterSettings = document.getElementById('meterSettings');
  el.exportBtn = document.getElementById('exportBtn');
  el.importInput = document.getElementById('importInput');
  el.resetBtn = document.getElementById('resetBtn');
  el.saveSettingsBtn = document.getElementById('saveSettingsBtn');
  el.installBtn = document.getElementById('installBtn');
  el.reminderBtn = document.getElementById('reminderBtn');
}

function saveStateSafe() {
  try {
    saveState(state, STATE_KEY);
    return true;
  } catch (error) {
    console.warn('Не удалось сохранить состояние', error);
    showToast('Не удалось сохранить данные браузера. Попробуйте экспорт JSON.', 'error', 6000);
    return false;
  }
}

function showToast(message, type = 'info', duration = 4000) {
  if (!el.toast) return;
  if (toastTimer) clearTimeout(toastTimer);
  el.toast.textContent = message;
  el.toast.className = `toast${type === 'error' ? ' error' : ''} is-visible`;
  toastTimer = setTimeout(() => {
    el.toast.classList.remove('is-visible');
  }, duration);
}

function updateBodyLock() {
  const locked = !el.reviewModal.hidden || !el.settingsModal.hidden || !el.photoViewer.hidden || !el.cropModal.hidden;
  document.body.classList.toggle('modal-open', locked);
}

function renderHeader() {
  const now = new Date();
  const deadline = deadlineInfo(state, now);
  const suffix = deadline.passed ? 'дедлайн прошёл' : `приём до ${deadline.label}`;
  el.headerSubtitle.textContent = `${monthLabelCap(now)} · ${suffix}`;
}

function lastSentText(meter) {
  if (meter.lastValue == null) return 'пред. не задано';
  const value = formatReading(meter, meter.lastValue);
  const last = state.submissions.find((submission) => submission.values && submission.values[meter.id] != null);
  if (!last) return `пред. ${value}`;
  const lastDate = new Date(last.at);
  if (Number.isNaN(lastDate.getTime())) return `пред. ${value}`;
  return `пред. ${value} · ${formatDate(lastDate)}`;
}

function createMeterCard(meter) {
  const card = document.createElement('article');
  card.className = 'meter-card';
  card.dataset.meterId = meter.id;
  const groupIcon = meter.group === 'water' ? 'water' : 'bolt';
  const unit = meter.group === 'water' ? 'м³' : 'кВт·ч';
  const placeholder = '0'.repeat(Math.min(Math.max(Number(meter.digits) || 5, 3), 8));
  card.innerHTML = `
    <div class="meter-top">
      <div class="meter-identity">
        <div class="meter-icon ${meter.group === 'water' ? 'water' : 'bolt'}">${icon(groupIcon)}</div>
        <div>
          <div class="meter-label">${escapeHtml(meter.label)}</div>
          <div class="meter-last" data-role="last">${escapeHtml(lastSentText(meter))}</div>
        </div>
      </div>
      <div class="meter-status" data-role="status"></div>
    </div>
    <div class="reading-row">
      <input class="reading-input" data-role="input" type="text" inputmode="numeric" autocomplete="off" spellcheck="false" placeholder="${placeholder}" value="${escapeHtml(meter.draft || '')}" aria-label="${escapeHtml(meter.label)}">
      <span class="unit">${unit}</span>
    </div>
    <div class="meter-warning" data-role="warning"></div>
    <div class="candidate-row" data-role="candidates"></div>
    <div class="meter-footer">
      <button class="photo-button" type="button" data-action="camera">${icon('camera')} Фото</button>
      <button class="photo-button secondary" type="button" data-action="gallery">${icon('gallery')} Галерея</button>
      <button class="photo-button secondary" type="button" data-action="crop" data-role="crop-btn" hidden>Кадр</button>
      <button class="thumb" type="button" data-action="view-photo" data-role="thumb" hidden aria-label="Посмотреть фото"><img alt="" data-role="thumb-img"></button>
    </div>
  `;
  return card;
}

function renderMeters() {
  el.waterMeters.innerHTML = '';
  el.electricMeters.innerHTML = '';

  for (const group of ['water', 'electricity']) {
    const container = group === 'water' ? el.waterMeters : el.electricMeters;
    const meters = enabledMeters(state, group);
    if (!meters.length) {
      container.innerHTML = '<div class="empty">Нет включённых счётчиков. Включите их в настройках.</div>';
      continue;
    }
    for (const meter of meters) {
      container.appendChild(createMeterCard(meter));
    }
  }

  for (const meter of enabledMeters(state)) {
    updateCardVisuals(meter.id);
    restoreThumb(meter.id);
  }
  updateHints();
}

function meterCard(id) {
  return el.waterMeters.querySelector(`[data-meter-id="${id}"]`)
    || el.electricMeters.querySelector(`[data-meter-id="${id}"]`);
}

function updateHints() {
  for (const group of ['water', 'electricity']) {
    const meters = enabledMeters(state, group);
    const filled = meters.filter((meter) => String(meter.draft || '').length > 0).length;
    const hint = group === 'water' ? el.waterHint : el.electricHint;
    hint.textContent = meters.length ? `${filled}/${meters.length} заполнено` : 'нет включённых';
  }
}

function setCardStatus(id, text, tone = '') {
  const card = meterCard(id);
  if (!card) return;
  const status = card.querySelector('[data-role="status"]');
  status.textContent = text;
  status.className = `meter-status${tone ? ` ${tone}` : ''}`;
}

function setCardOcr(id, active) {
  const card = meterCard(id);
  if (!card) return;
  card.classList.toggle('is-ocr', active);
}

function updateCardVisuals(id) {
  const meter = getMeter(state, id);
  const card = meterCard(id);
  if (!meter || !card) return;

  const input = card.querySelector('[data-role="input"]');
  if (input && input.value !== (meter.draft || '')) input.value = meter.draft || '';

  const last = card.querySelector('[data-role="last"]');
  last.textContent = lastSentText(meter);

  const warning = card.querySelector('[data-role="warning"]');
  card.classList.remove('is-ok', 'is-warning', 'is-invalid');
  warning.className = 'meter-warning';

  if (!String(meter.draft || '').length) {
    setCardStatus(id, '');
    warning.textContent = 'Введите показание или сделайте фото.';
    return;
  }

  const draftDate = meter.draftAt ? new Date(meter.draftAt) : null;
  const stale = draftDate && !Number.isNaN(draftDate.getTime()) && !isSameMonth(meter.draftAt);
  const staleText = stale ? `Черновик от ${formatDate(draftDate)}. ` : '';
  const result = validateReading(meter, meter.draft);
  if (!result.ok) {
    card.classList.add('is-invalid');
    setCardStatus(id, 'Проверьте', 'invalid');
    warning.textContent = staleText + result.reason;
    warning.classList.add('invalid');
    return;
  }
  if (result.warning) {
    card.classList.add('is-warning');
    setCardStatus(id, 'Проверьте', 'warning');
    warning.textContent = staleText + result.warning;
    warning.classList.add('warning');
    return;
  }
  if (stale) {
    card.classList.add('is-warning');
    setCardStatus(id, 'Проверьте', 'warning');
    warning.textContent = `${staleText}${result.delta != null ? `Расход: ${result.delta}` : 'Заполнено'}`;
    warning.classList.add('warning');
    return;
  }
  card.classList.add('is-ok');
  setCardStatus(id, 'OK', 'ok');
  warning.textContent = result.delta != null ? `Расход: ${result.delta}` : 'Заполнено';
  warning.classList.add('ok');
}

function updateCardValidation(id) {
  updateCardVisuals(id);
  updateHints();
  renderStatus();
}

function restoreThumb(id) {
  const card = meterCard(id);
  if (!card) return;
  const thumb = card.querySelector('[data-role="thumb"]');
  const image = card.querySelector('[data-role="thumb-img"]');
  const cropBtn = card.querySelector('[data-role="crop-btn"]');
  const photo = photos.get(id);
  if (photo) {
    image.src = photo.cropUrl || photo.url;
    image.alt = `Фото: ${getMeter(state, id)?.label || ''}`;
    thumb.hidden = false;
    if (cropBtn) cropBtn.hidden = false;
  } else {
    image.removeAttribute('src');
    thumb.hidden = true;
    if (cropBtn) cropBtn.hidden = true;
  }
}

function showCandidates(id, candidates) {
  const card = meterCard(id);
  if (!card) return;
  const container = card.querySelector('[data-role="candidates"]');
  container.innerHTML = '';
  const meter = getMeter(state, id);
  if (!meter) return;
  const unique = [];
  for (const candidate of candidates || []) {
    if (!unique.some((item) => item.value === candidate.value)) unique.push(candidate);
    if (unique.length >= 4) break;
  }
  const current = meter.draft;
  if (!unique.length || (unique.length === 1 && unique[0].value === current)) return;

  const label = document.createElement('span');
  label.className = 'candidate-label';
  label.textContent = 'OCR:';
  container.appendChild(label);

  unique.forEach((candidate, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `candidate-chip${index === 0 ? ' is-best' : ''}`;
    button.dataset.action = 'candidate';
    button.dataset.value = candidate.value;
    button.textContent = formatReading(meter, candidate.value);
    container.appendChild(button);
  });
}

function updateMeterDraft(id, raw, { syncInput = false } = {}) {
  const meter = getMeter(state, id);
  if (!meter) return;
  const digits = digitsOnly(raw);
  meter.draft = digits;
  meter.draftAt = digits ? new Date().toISOString() : null;
  saveStateSafe();
  if (syncInput) {
    const card = meterCard(id);
    const input = card?.querySelector('[data-role="input"]');
    input.value = digits;
  }
  updateCardValidation(id);
}

function handleDraftInput(event) {
  const input = event.target.closest('[data-role="input"]');
  if (!input) return;
  const card = input.closest('[data-meter-id]');
  if (!card) return;
  const digits = digitsOnly(input.value);
  if (input.value !== digits) input.value = digits;
  updateMeterDraft(card.dataset.meterId, digits);
}

function startCapture(meterId, source = 'camera') {
  const meter = getMeter(state, meterId);
  if (!meter) return;
  pendingPhoto = { meterId };
  const input = source === 'camera' ? el.cameraInput : el.galleryInput;
  input.value = '';
  if (source === 'camera') warmUpOcr();
  input.click();
}

async function handlePhoto(meterId, file) {
  const meter = getMeter(state, meterId);
  if (!meter) return;
  const existing = photos.get(meterId);
  if (existing?.url) URL.revokeObjectURL(existing.url);
  if (existing?.cropUrl) URL.revokeObjectURL(existing.cropUrl);
  const url = URL.createObjectURL(file);
  photos.set(meterId, { file, url, cropUrl: null });
  restoreThumb(meterId);
  await openCropEditor(meterId, file);
}

/**
 * Запускает распознавание уже подготовленного изображения (кроп или всё фото).
 * Возвращает результат OCR; бросает ошибку, если Tesseract не смог.
 */
async function runOcrForMeter(meterId, imageSource, { onProgress } = {}) {
  const meter = getMeter(state, meterId);
  if (!meter) return null;
  const job = {
    version: (photoJobs.get(meterId)?.version || 0) + 1,
    startingDraft: meter.draft,
  };
  photoJobs.set(meterId, job);
  const isCurrent = () => photoJobs.get(meterId) === job;

  setCardOcr(meterId, true);
  setCardStatus(meterId, 'Распознаю', 'progress');
  const warning = meterCard(meterId)?.querySelector('[data-role="warning"]');
  if (warning) warning.textContent = 'Распознаю цифры…';

  try {
    const result = await recognizeImage(imageSource, meter, (message) => {
      if (!isCurrent()) return;
      const text = describeProgress(message);
      if (text) {
        setCardStatus(meterId, text, 'progress');
        const node = meterCard(meterId)?.querySelector('[data-role="warning"]');
        if (node) node.textContent = text;
        onProgress?.(message);
      }
    });

    if (!isCurrent()) return null;
    setCardOcr(meterId, false);
    if (result.best) {
      const editedWhileReading = job.startingDraft && meter.draft && meter.draft !== job.startingDraft;
      if (editedWhileReading) {
        showCandidates(meterId, result.candidates);
        updateCardValidation(meterId);
        showToast(`OCR предложил ${formatReading(meter, result.best.value)} — можно выбрать вариант или оставить своё`);
        return result;
      }
      updateMeterDraft(meterId, result.best.value, { syncInput: true });
      showCandidates(meterId, result.candidates);
      const percent = Math.round(result.confidence || 0);
      showToast(`Распознано: ${formatReading(meter, result.best.value)}${percent ? ` · уверенность ${percent}%` : ''}`);
    } else {
      setCardStatus(meterId, 'Вручную', 'warning');
      const node = meterCard(meterId)?.querySelector('[data-role="warning"]');
      if (node) node.textContent = 'Не удалось распознать цифры. Введите показание вручную.';
      showToast('OCR не нашёл цифры — введите вручную', 'error');
    }
    return result;
  } catch (error) {
    if (!isCurrent()) return null;
    console.warn('OCR error', error);
    setCardOcr(meterId, false);
    setCardStatus(meterId, 'Ошибка OCR', 'invalid');
    const node = meterCard(meterId)?.querySelector('[data-role="warning"]');
    if (node) node.textContent = error.message || 'Ошибка распознавания. Введите вручную.';
    showToast(error.message || 'Ошибка OCR', 'error', 6000);
    throw error;
  }
}

function renderStatus() {
  const now = new Date();
  const meters = enabledMeters(state);
  const filled = meters.filter((meter) => validateReading(meter, meter.draft).ok).length;
  const waterMeters = enabledMeters(state, 'water');
  const electricMeters = enabledMeters(state, 'electricity');
  const monthSubs = submissionsForMonth(state);
  const waterSent = monthSubs.some((submission) => submission.type === 'water' && submission.water?.email === 'confirmed');
  const peSent = monthSubs.some((submission) => submission.type === 'electricity' && ['verified', 'manual'].includes(submission.pe?.status));
  const missingConfig = !state.settings.tszhEmail || !state.settings.peAccount;
  const allSent = meters.length > 0
    && (!waterMeters.length || waterSent)
    && (!electricMeters.length || peSent);

  let title = `Заполнено ${filled} из ${meters.length}`;
  let text = '';
  if (!meters.length) {
    title = 'Все счётчики выключены';
    text = 'Включите нужные счётчики в настройках.';
  } else if (allSent) {
    title = 'За этот месяц всё отправлено';
    text = 'Все показания отмечены как переданные.';
  } else {
    const parts = [];
    if (waterMeters.length) parts.push(`Вода: ${waterSent ? 'отправлена' : 'не отправлена'}`);
    if (electricMeters.length) parts.push(`ЭЭ: ${peSent ? 'отправлена' : 'не отправлена'}`);
    text = parts.join(' · ');
    if (missingConfig) text += '. Настройте email ТСЖ и лицевой счёт.';
  }

  const percent = allSent ? 100 : meters.length ? Math.round((filled / meters.length) * 100) : 0;
  el.statusCard.innerHTML = `
    <div class="status-row">
      <div>
        <h2>${escapeHtml(title)}</h2>
        <p>${escapeHtml(text)}</p>
      </div>
      <button class="status-link" type="button" data-action="open-settings">Настроить</button>
    </div>
    <div class="progress-bar"><span style="width:${percent}%"></span></div>
  `;
}

function historyValuesText(submission) {
  const entries = Object.entries(submission.values || {});
  if (!entries.length) return '';
  return entries
    .map(([meterId, value]) => {
      const meter = getMeter(state, meterId);
      return `${meter?.label || meterId}: ${meter ? formatReading(meter, value) : value}`;
    })
    .join(' · ');
}

function renderHistory() {
  if (!state.submissions.length) {
    el.historyList.innerHTML = '<div class="empty">Пока нет отправок.</div>';
    return;
  }
  const items = state.submissions.slice(0, 5).map((submission) => {
    const values = historyValuesText(submission);
    const isWater = submission.type === 'water';
    const title = isWater ? 'Письмо в ТСЖ' : 'Пермэнергосбыт';
    const status = isWater
      ? 'письмо'
      : submission.pe?.status === 'manual' ? 'вручную' : 'принято';
    const badgeClass = isWater || submission.pe?.status === 'manual' ? 'history-badge warn' : 'history-badge';
    return `
      <div class="history-item">
        <div class="history-date">${escapeHtml(formatDateTime(submission.at))}</div>
        <div class="history-main"><strong>${escapeHtml(title)}</strong>${escapeHtml(values)}</div>
        <span class="${badgeClass}">${escapeHtml(status)}</span>
      </div>
    `;
  });
  el.historyList.innerHTML = items.join('');
}

function renderAll() {
  renderHeader();
  renderMeters();
  renderStatus();
  renderHistory();
}

function deriveReview() {
  const waterMeters = enabledMeters(state, 'water');
  const electricMeters = enabledMeters(state, 'electricity');
  const waterChecks = waterMeters.map((meter) => ({ meter, validation: validateReading(meter, meter.draft) }));
  const electricChecks = electricMeters.map((meter) => ({ meter, validation: validateReading(meter, meter.draft) }));
  const waterValuesReady = waterMeters.length > 0 && waterChecks.every((check) => check.validation.ok);
  const electricReady = electricMeters.length > 0 && electricChecks.every((check) => check.validation.ok);
  const waterEmail = waterValuesReady
    ? buildWaterEmail(state)
    : { ok: false, error: 'Заполните показания воды' };
  const readings = {};
  for (const check of electricChecks) {
    if (check.validation.ok && check.meter.tariff) {
      readings[check.meter.tariff] = check.validation.value;
    }
  }
  return {
    waterMeters,
    electricMeters,
    waterChecks,
    electricChecks,
    waterValuesReady,
    electricReady,
    waterEmail,
    readings,
  };
}

function openModal(modal) {
  modal.hidden = false;
  updateBodyLock();
}

function closeReview() {
  el.reviewModal.hidden = true;
  reviewState = null;
  updateBodyLock();
}

function closeSettings() {
  el.settingsModal.hidden = true;
  updateBodyLock();
}

function openReview() {
  if (!el.reviewModal.hidden) return;
  if (cropState) closeCropEditor();
  const derived = deriveReview();
  if (!derived.waterValuesReady && !derived.electricReady) {
    showToast('Сначала заполните хотя бы воду или электроэнергию', 'error');
    return;
  }
  reviewState = {
    peAccount: String(state.settings.peAccount || '').trim(),
    peForm: null,
    peError: '',
    peLoading: false,
    peResult: null,
    waterEmailOpened: false,
    waterConfirmed: null,
  };
  closeSettings();
  openModal(el.reviewModal);
  renderReview();
  if (reviewState.peAccount && derived.electricReady) {
    loadPeForm();
  }
}

function waterSectionHtml(derived) {
  if (!derived.waterMeters.length) return '';
  let html = '<section class="review-section"><h3>Вода</h3>';

  if (reviewState.waterConfirmed) {
    const values = reviewState.waterConfirmed.values || {};
    const lines = Object.entries(values)
      .map(([meterId, value]) => {
        const meter = getMeter(state, meterId);
        return `<li><span>${escapeHtml(meter?.label || meterId)}</span><span class="value">${escapeHtml(meter ? formatReading(meter, value) : value)}</span></li>`;
      })
      .join('');
    return `${html}<div class="notice success">${DEMO ? 'Тест: письмо отмечено как отправленное (никуда не ушло).' : 'Письмо отмечено как отправленное.'}</div><ul class="review-list">${lines}</ul></section>`;
  }

  if (!derived.waterValuesReady) {
    const problems = derived.waterChecks
      .filter((check) => !check.validation.ok)
      .map((check) => `${escapeHtml(check.meter.label)}: ${escapeHtml(check.validation.reason)}`)
      .join('<br>');
    return `${html}<div class="notice warning"><p>Вода не готова к отправке:</p><p>${problems || 'Заполните показания'}</p></div></section>`;
  }

  const lines = derived.waterChecks
    .map((check) => {
      const delta = check.validation.delta;
      return `<li><span>${escapeHtml(check.meter.label)}</span><span class="value">${escapeHtml(formatReading(check.meter, check.meter.draft))}${delta != null ? ` <span class="delta">+${delta}</span>` : ''}</span></li>`;
    })
    .join('');
  html += `<ul class="review-list">${lines}</ul>`;

  const staleMeters = derived.waterChecks.filter((check) => {
    const date = check.meter.draftAt ? new Date(check.meter.draftAt) : null;
    return date && !Number.isNaN(date.getTime()) && !isSameMonth(check.meter.draftAt);
  });
  if (staleMeters.length) {
    html += `<div class="notice warning">Есть черновик с прошлого месяца: ${escapeHtml(staleMeters.map((check) => check.meter.label).join(', '))}. Проверьте, что цифры актуальны.</div>`;
  }

  if (!derived.waterEmail.ok) {
    html += `<div class="notice error">${escapeHtml(derived.waterEmail.error)}</div>`;
    html += '<div class="review-actions"><button class="secondary-button" type="button" data-action="open-settings">Настроить email</button></div>';
    return `${html}</section>`;
  }

  html += `<p class="review-email-to">Кому: ${escapeHtml(derived.waterEmail.to)}</p>`;
  html += `<details class="review-email-preview"><summary>Тема и текст письма</summary><pre>${escapeHtml(`Тема: ${derived.waterEmail.subject}\n\n${derived.waterEmail.body}`)}</pre></details>`;

  if (reviewState.waterEmailOpened) {
    html += DEMO
      ? '<div class="notice info">Тестовый режим: письмо не отправлено. Текст ниже. Нажмите «Я отправил письмо (тест)», чтобы проверить историю.</div>'
      : '<div class="notice info">Письмо открыто в Mail. Нажмите «Отправить» и вернитесь сюда.</div>';
    html += `<div class="review-actions"><button class="primary-button" type="button" data-action="confirm-water">${DEMO ? 'Я отправил письмо (тест)' : 'Я отправил письмо'}</button><button class="secondary-button" type="button" data-action="cancel-water-email">Не отправлял</button></div>`;
  } else {
    html += DEMO
      ? '<div class="notice info">Тестовый режим: письмо никуда не уйдёт. Проверьте текст и нажмите «Показать письмо (тест)».</div>'
      : '<div class="notice info">В Mail останется нажать «Отправить» — это единственный ручной шаг.</div>';
    html += `<div class="review-actions"><button class="primary-button" type="button" data-action="send-water">${DEMO ? 'Показать письмо (тест)' : 'Открыть письмо в Mail'}</button>`;
    if (!DEMO && derived.waterMeters.some((meter) => photos.has(meter.id))) {
      html += '<button class="secondary-button" type="button" data-action="share-water">Поделиться с фото</button>';
    }
    html += '</div>';
  }

  return `${html}</section>`;
}

function peTableHtml(derived) {
  const form = reviewState.peForm;
  if (!form) return '';
  const rows = form.tariffs.map((row) => {
    const meter = derived.electricMeters.find((item) => item.tariff === row.tariff);
    const value = derived.readings[row.tariff];
    const newText = value != null
      ? (meter ? formatReading(meter, value) : String(value))
      : '—';
    return `<tr><td>${escapeHtml(row.tariff)} ${escapeHtml(row.label)}</td><td>${escapeHtml(formatPeValue(row.previousValue))}</td><td class="new-value">${escapeHtml(newText)}</td></tr>`;
  }).join('');
  return `<table class="review-table"><thead><tr><th>Тариф</th><th>Пред.</th><th>Новое</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function peMismatch(derived) {
  const form = reviewState.peForm;
  if (!form) return { missing: [], extra: [], duplicate: false };
  const appTariffs = derived.electricMeters.map((meter) => meter.tariff).filter(Boolean);
  const formTariffs = form.tariffs.map((row) => row.tariff);
  const missing = appTariffs.filter((tariff) => !formTariffs.includes(tariff));
  const extra = formTariffs.filter((tariff) => !appTariffs.includes(tariff));
  const duplicate = new Set(formTariffs).size !== formTariffs.length;
  return { missing, extra, duplicate };
}

function peSectionHtml(derived) {
  if (!derived.electricMeters.length) return '';
  let html = '<section class="review-section"><h3>Электроэнергия</h3>';

  if (reviewState.peResult) {
    const lines = Object.entries(reviewState.peResult.readings || {})
      .map(([tariff, value]) => {
        const meter = state.meters.find((item) => item.group === 'electricity' && item.tariff === tariff);
        return `<li><span>${escapeHtml(tariff)}${meter ? ` · ${escapeHtml(meter.label)}` : ''}</span><span class="value">${escapeHtml(meter ? formatReading(meter, value) : value)}</span></li>`;
      })
      .join('');
    if (reviewState.peResult.status === 'verified' || reviewState.peResult.status === 'manual') {
      const successText = DEMO
        ? (reviewState.peResult.status === 'verified' ? 'Тест: показания «приняты» и «подтверждены». На сайт ничего не ушло.' : 'Тест: показания отмечены как принятые вручную.')
        : (reviewState.peResult.status === 'verified' ? 'Показания приняты и подтверждены повторным чтением формы.' : 'Показания отмечены как принятые вручную.');
      html += `<div class="notice success">${successText}</div>`;
      if (lines) html += `<ul class="review-list">${lines}</ul>`;
      html += '<div class="review-actions"><button class="primary-button" type="button" data-action="close-review">Готово</button></div>';
      return `${html}</section>`;
    }
    if (reviewState.peAccount) {
      html += `<p class="review-email-to">Лицевой счёт: ${escapeHtml(reviewState.peAccount)}</p>`;
    }
    if (lines) html += `<ul class="review-list">${lines}</ul>`;
    if (reviewState.peResult.status === 'unverified') {
      html += '<div class="notice warning">Сайт ответил, но подтвердить принятие не удалось. Не отправляйте повторно, пока не проверите личный кабинет.</div>';
      html += `<div class="review-actions"><button class="secondary-button" type="button" data-action="verify-pe">Проверить ещё раз</button><button class="secondary-button" type="button" data-action="manual-pe">Я проверил в ЛК — принято</button>${DEMO ? '' : '<button class="secondary-button" type="button" data-action="open-pe">Открыть форму на сайте</button>'}</div>`;
    } else {
      html += `<div class="notice error">${escapeHtml(reviewState.peResult.message)}</div>`;
      html += `<div class="review-actions"><button class="secondary-button" type="button" data-action="verify-pe">Проверить принятие</button>${DEMO ? '' : '<button class="secondary-button" type="button" data-action="open-pe">Открыть форму на сайте</button>'}<button class="secondary-button" type="button" data-action="copy-pe">Скопировать значения</button></div>`;
    }
    return `${html}</section>`;
  }

  if (!derived.electricReady) {
    const problems = derived.electricChecks
      .filter((check) => !check.validation.ok)
      .map((check) => `${escapeHtml(check.meter.label)}: ${escapeHtml(check.validation.reason)}`)
      .join('<br>');
    return `${html}<div class="notice warning"><p>Электроэнергия не готова к отправке:</p><p>${problems || 'Заполните показания'}</p></div></section>`;
  }

  if (!reviewState.peAccount) {
    html += '<div class="notice warning">Не указан лицевой счёт Пермэнергосбыта.</div>';
    html += '<div class="review-actions"><button class="secondary-button" type="button" data-action="open-settings">Указать счёт</button></div>';
    return `${html}</section>`;
  }

  html += `<p class="review-email-to">Лицевой счёт: ${escapeHtml(reviewState.peAccount)}</p>`;

  if (reviewState.peLoading && !reviewState.peForm) {
    html += '<div class="notice info"><span class="spinner"></span> Проверяю счёт и предыдущие показания…</div>';
    return `${html}</section>`;
  }

  if (reviewState.peError) {
    html += `<div class="notice error">${escapeHtml(reviewState.peError)}</div>`;
    html += `<div class="review-actions"><button class="secondary-button" type="button" data-action="reload-pe">Повторить проверку</button>${DEMO ? '' : '<button class="secondary-button" type="button" data-action="open-pe">Открыть форму на сайте</button>'}</div>`;
    return `${html}</section>`;
  }

  if (!reviewState.peForm) {
    html += '<div class="notice info">Форма ещё не проверена.</div>';
    return `${html}</section>`;
  }

  const form = reviewState.peForm;
  html += `<p class="review-email-to">${escapeHtml(form.address || state.settings.peAddress || 'Адрес не указан')}</p>`;
  if (form.meterType || form.meterNumber) {
    html += `<p class="review-email-to">${escapeHtml(form.meterType)}${form.meterNumber ? ` · №${escapeHtml(form.meterNumber)}` : ''}</p>`;
  }
  html += peTableHtml(derived);

  const mismatch = peMismatch(derived);
  if (mismatch.duplicate) {
    html += '<div class="notice error">В форме несколько счётчиков с одинаковыми тарифами. Автоматическая отправка для такого счёта не поддерживается — передайте через сайт.</div>';
  } else if (mismatch.missing.length) {
    html += `<div class="notice error">В форме счёта нет тарифов: ${escapeHtml(mismatch.missing.join(', '))}.</div>`;
  } else if (mismatch.extra.length) {
    html += `<div class="notice warning">В счёте есть тарифы, которых нет в приложении: ${escapeHtml(mismatch.extra.join(', '))}. Чтобы не отправить неполные показания, используйте сайт.</div>`;
  } else {
    const lower = form.tariffs.filter((row) => {
      const value = derived.readings[row.tariff];
      return value != null && Number(value) < row.previousValue - 0.001;
    });
    if (lower.length) {
      html += `<div class="notice error">Новое значение меньше предыдущего: ${escapeHtml(lower.map((row) => row.tariff).join(', '))}. Сайт потребует отдельное подтверждение и фото.</div>`;
    }
  }

  const mismatchBlocks = mismatch.duplicate || mismatch.missing.length || mismatch.extra.length;
  const lowerBlocks = form.tariffs.some((row) => {
    const value = derived.readings[row.tariff];
    return value != null && Number(value) < row.previousValue - 0.001;
  });

  if (reviewState.peLoading) {
    html += `<div class="notice info"><span class="spinner"></span> <span id="peProgress">${escapeHtml(reviewState.peLoadingLabel || 'Отправляю показания…')}</span></div>`;
  } else {
    html += DEMO
      ? '<div class="notice info">Тестовый режим: запрос никуда не уйдёт. После «отправки» история и последние показания обновятся локально.</div>'
      : '<div class="notice info">После отправки приложение перечитает форму и проверит, что показания действительно приняты.</div>';
    html += '<div class="review-actions"><button class="primary-button" type="button" data-action="send-pe"';
    if (mismatchBlocks || lowerBlocks) html += ' disabled';
    html += `>${DEMO ? 'Отправить (тест)' : 'Отправить в Пермэнергосбыт'}</button>`;
    html += `<div class="button-row">${DEMO ? '' : '<button class="secondary-button" type="button" data-action="open-pe">Открыть форму</button>'}<button class="secondary-button" type="button" data-action="copy-pe">Скопировать</button></div></div>`;
  }

  return `${html}</section>`;
}

function renderReview() {
  if (!reviewState || el.reviewModal.hidden) return;
  const derived = deriveReview();
  const hasWater = derived.waterMeters.length > 0;
  const hasElectric = derived.electricMeters.length > 0;
  const parts = [];
  if (hasWater) parts.push(waterSectionHtml(derived));
  if (hasElectric) parts.push(peSectionHtml(derived));
  if (!parts.length) {
    parts.push('<div class="notice warning">Нет включённых счётчиков.</div>');
  }
  parts.push('<div class="review-actions"><button class="secondary-button" type="button" data-action="close-review">Закрыть</button></div>');
  el.reviewContent.innerHTML = parts.join('');
}

function setPeProgress(text) {
  const node = document.getElementById('peProgress');
  if (node) node.textContent = text;
}

async function sendWaterEmail() {
  const derived = deriveReview();
  if (!derived.waterEmail.ok) {
    showToast(derived.waterEmail.error || 'Письмо не готово', 'error');
    return;
  }
  if (DEMO) {
    try {
      await copyText(`Тема: ${derived.waterEmail.subject}\n\n${derived.waterEmail.body}`);
    } catch {
      /* ignore */
    }
    reviewState.waterEmailOpened = true;
    renderReview();
    showToast('Тест: письмо не отправлено, текст скопирован');
    return;
  }
  try {
    openMailto(derived.waterEmail);
    reviewState.waterEmailOpened = true;
    renderReview();
    showToast('Черновик открыт в Mail. Нажмите «Отправить» и вернитесь сюда.');
  } catch (error) {
    showToast(error.message || 'Не удалось открыть Mail', 'error');
  }
}

async function shareWater() {
  if (DEMO) {
    showToast('В тестовом режиме отправка недоступна');
    return;
  }
  const derived = deriveReview();
  if (!derived.waterEmail.ok) {
    showToast(derived.waterEmail.error || 'Письмо не готово', 'error');
    return;
  }
  const files = derived.waterMeters
    .map((meter) => photos.get(meter.id)?.file)
    .filter(Boolean);
  if (!files.length) {
    showToast('Нет фотографий для отправки', 'error');
    return;
  }
  const rs = reviewState;
  try {
    await shareWaterEmailWithPhotos(derived.waterEmail, files);
    if (reviewState === rs) {
      rs.waterEmailOpened = true;
      renderReview();
      showToast('Если отправили через Mail — подтвердите отправку.');
    }
  } catch (error) {
    if (error?.name === 'AbortError') return;
    showToast(error.message || 'Не удалось поделиться', 'error');
  }
}

function confirmWaterSent() {
  const waterMeters = enabledMeters(state, 'water');
  const values = {};
  for (const meter of waterMeters) {
    const validation = validateReading(meter, meter.draft);
    if (!validation.ok) {
      showToast(`${meter.label}: ${validation.reason}`, 'error');
      return;
    }
    values[meter.id] = validation.value;
  }
  const email = buildWaterEmail(state);
  for (const meter of waterMeters) {
    meter.lastValue = values[meter.id];
    meter.draft = '';
    meter.draftAt = null;
  }
  addSubmission(state, {
    type: 'water',
    values,
    water: {
      email: 'confirmed',
      to: email.ok ? email.to : state.settings.tszhEmail,
      subject: email.ok ? email.subject : '',
    },
  });
  saveStateSafe();
  if (reviewState) {
    reviewState.waterConfirmed = { values, at: new Date().toISOString() };
    reviewState.waterEmailOpened = false;
  }
  renderAll();
  renderReview();
  showToast('Письмо отмечено как отправленное');
}

function demoPeForm() {
  const t1 = getMeter(state, 'electric_day')?.lastValue;
  const t2 = getMeter(state, 'electric_night')?.lastValue;
  return {
    accountId: 'DEMO',
    address: 'Демо-адрес, кв. 0',
    meterType: 'Электроэнергия (демо)',
    meterNumber: '000000',
    tariffs: [
      { tariff: 'T1', label: 'день', fieldName: 'demo_t1', previousValue: t1 == null ? 11893 : Number(t1), meterName: 'Электроэнергия (демо)' },
      { tariff: 'T2', label: 'ночь', fieldName: 'demo_t2', previousValue: t2 == null ? 496 : Number(t2), meterName: 'Электроэнергия (демо)' },
    ],
    hiddenFields: { account_id: 'DEMO', is_business_proc_step4: '0', totalSum: '0', action: 'measures_without_auth' },
  };
}

function demoSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function demoLookupMeasureForm() {
  await demoSleep(350);
  return demoPeForm();
}

async function demoSubmitAndVerify(account, readings, { onProgress } = {}) {
  onProgress?.('lookup');
  await demoSleep(300);
  const before = demoPeForm();
  const form = demoPeForm();
  for (const [tariff, value] of Object.entries(readings)) {
    const row = form.tariffs.find((item) => item.tariff === tariff);
    if (row) row.previousValue = Number(value);
  }
  onProgress?.('submit');
  await demoSleep(450);
  onProgress?.('verify');
  await demoSleep(450);
  return { before, submitted: { status: 200, text: 'demo' }, verified: true, form };
}

async function demoVerifyReadings(account, readings) {
  await demoSleep(400);
  const form = demoPeForm();
  for (const [tariff, value] of Object.entries(readings)) {
    const row = form.tariffs.find((item) => item.tariff === tariff);
    if (row) row.previousValue = Number(value);
  }
  return { verified: true, form };
}

async function loadPeForm() {
  if (!reviewState) return;
  const account = reviewState.peAccount || String(state.settings.peAccount || '').trim();
  if (!account) return;
  const rs = reviewState;
  rs.peLoading = true;
  rs.peLoadingLabel = 'Проверяю счёт…';
  rs.peError = '';
  rs.peResult = null;
  renderReview();
  try {
    const form = await peLookupFn(account);
    if (reviewState !== rs) return;
    rs.peForm = form;
    rs.peLoading = false;
    state.settings.peAccount = account;
    state.settings.peAddress = form.address;
    state.settings.peMeterType = form.meterType;
    state.settings.peMeterNumber = form.meterNumber;
    state.settings.peTariffs = form.tariffs;
    state.settings.peCheckedAt = new Date().toISOString();
    for (const meter of state.meters.filter((item) => item.group === 'electricity' && item.tariff)) {
      const row = form.tariffs.find((item) => item.tariff === meter.tariff);
      if (row) meter.lastValue = row.previousValue;
    }
    saveStateSafe();
    renderMeters();
    renderStatus();
    renderReview();
  } catch (error) {
    if (reviewState !== rs) return;
    rs.peLoading = false;
    rs.peError = error.message || 'Не удалось получить форму';
    renderReview();
  }
}

function applyPeSuccess(readings, status = 'verified') {
  const values = {};
  for (const [tariff, value] of Object.entries(readings)) {
    const meter = state.meters.find((item) => item.group === 'electricity' && item.tariff === tariff);
    if (!meter) continue;
    meter.lastValue = Number(value);
    meter.draft = '';
    meter.draftAt = null;
    values[meter.id] = Number(value);
  }
  addSubmission(state, {
    type: 'electricity',
    values,
    pe: {
      status,
      account: state.settings.peAccount,
      tariffs: readings,
    },
  });
  saveStateSafe();
  renderAll();
  if (reviewState) {
    reviewState.peLoading = false;
    reviewState.peForm = reviewState.peForm || null;
    reviewState.peResult = { status, readings };
    renderReview();
  }
  showToast(status === 'verified' ? 'Показания приняты и подтверждены' : 'Показания отмечены как принятые');
}

async function sendPe() {
  if (!reviewState || reviewState.peLoading) return;
  const derived = deriveReview();
  if (!derived.electricReady) {
    showToast('Электроэнергия не готова', 'error');
    return;
  }
  const account = reviewState.peAccount;
  const readings = derived.readings;
  const rs = reviewState;
  rs.peLoading = true;
  rs.peLoadingLabel = 'Отправляю показания…';
  rs.peError = '';
  rs.peResult = null;
  renderReview();

  const steps = {
    lookup: 'Читаю форму и предыдущие показания…',
    submit: 'Отправляю показания…',
    verify: 'Проверяю, что сайт принял показания…',
  };

  try {
    const result = await peSubmitFn(account, readings, {
      onProgress: (step) => {
        if (reviewState === rs) setPeProgress(steps[step] || 'Отправляю…');
      },
    });
    if (result.verified) {
      applyPeSuccess(readings, 'verified');
      return;
    }
    if (reviewState === rs) {
      rs.peLoading = false;
      rs.peResult = { status: 'unverified', readings, message: 'Сайт ответил, но подтверждение не получено' };
      renderReview();
      showToast('Сайт ответил, но подтвердить принятие не удалось', 'error', 6000);
    }
  } catch (error) {
    console.warn('PE submit error', error);
    if (reviewState === rs) {
      rs.peLoading = false;
      rs.peResult = { status: 'error', readings, message: error.message || 'Ошибка отправки', code: error.code };
      renderReview();
    }
    showToast(error.message || 'Ошибка отправки в Пермэнергосбыт', 'error', 6000);
  }
}

async function verifyPeAgain() {
  const rs = reviewState;
  if (!rs || rs.peLoading) return;
  const readings = rs.peResult?.readings || deriveReview().readings;
  if (!readings || !Object.keys(readings).length) {
    showToast('Нет значений для проверки', 'error');
    return;
  }
  rs.peResult = null;
  rs.peLoading = true;
  rs.peLoadingLabel = 'Проверяю принятие…';
  rs.peError = '';
  renderReview();
  try {
    const result = await peVerifyFn(rs.peAccount, readings, { attempts: 4, initialDelayMs: 500, delayMs: 3000 });
    if (result.verified) {
      applyPeSuccess(readings, 'verified');
      return;
    }
    if (reviewState === rs) {
      rs.peLoading = false;
      rs.peResult = { status: 'unverified', readings, message: 'Подтверждение не найдено' };
      renderReview();
      showToast('Пока не подтверждено — проверьте личный кабинет', 'error', 6000);
    }
  } catch (error) {
    if (reviewState === rs) {
      rs.peLoading = false;
      rs.peResult = { status: 'unverified', readings, message: error.message };
      renderReview();
    }
    showToast(error.message || 'Ошибка проверки', 'error');
  }
}

function manualConfirmPe() {
  const readings = reviewState?.peResult?.readings || deriveReview().readings;
  if (!readings || !Object.keys(readings).length) {
    showToast('Нет значений для подтверждения', 'error');
    return;
  }
  applyPeSuccess(readings, 'manual');
}

function openPeForm() {
  if (DEMO) {
    showToast('В тестовом режиме на сайт ничего не отправляется');
    return;
  }
  const readings = reviewState?.peResult?.readings || deriveReview().readings;
  if (readings && Object.keys(readings).length) {
    copyText(peClipboardText(readings)).catch(() => {});
    showToast('Значения скопированы. Вставьте их в форму на сайте.');
  }
  window.open(PE_FORM_URL, '_blank', 'noopener');
}

async function copyPeValues() {
  const readings = reviewState?.peResult?.readings || deriveReview().readings;
  try {
    await copyText(peClipboardText(readings));
    showToast('Значения скопированы');
  } catch {
    showToast('Не удалось скопировать', 'error');
  }
}

function openSettings() {
  if (!el.settingsModal.hidden) return;
  if (cropState) closeCropEditor();
  closeReview();
  el.setApartment.value = state.settings.apartment || '';
  el.setName.value = state.settings.name || '';
  el.setTszhEmail.value = state.settings.tszhEmail || '';
  el.setEmailSubject.value = state.settings.emailSubject || '';
  el.setEmailHeader.value = state.settings.emailHeader || '';
  el.setEmailFooter.value = state.settings.emailFooter || '';
  el.setPeAccount.value = state.settings.peAccount || '';
  el.settingsVersion.textContent = `Версия ${BUILD} · данные только на этом устройстве`;
  renderMeterSettings();
  renderPeLookupResult();
  openModal(el.settingsModal);
}

function renderMeterSettings() {
  el.meterSettings.innerHTML = state.meters.map((meter) => {
    const group = meter.group === 'water' ? 'вода' : 'ЭЭ';
    const tariff = meter.tariff ? ` · ${meter.tariff}` : '';
    return `
      <details data-meter-id="${escapeHtml(meter.id)}">
        <summary><span>${escapeHtml(meter.label)}</span><span class="hint">${group}${tariff}</span></summary>
        <div class="settings-grid">
          <label class="field wide"><span>Название</span><input type="text" data-field="label" value="${escapeHtml(meter.label)}"></label>
          <label class="field"><span>Цифр передавать</span><input type="number" inputmode="numeric" min="3" max="8" data-field="digits" value="${Number(meter.digits) || 5}"></label>
          <label class="field"><span>Макс. расход/мес</span><input type="number" inputmode="numeric" min="1" data-field="maxMonthly" value="${Number(meter.maxMonthly) || 100}"></label>
          <label class="field wide"><span>Предыдущее показание</span><input type="text" inputmode="numeric" data-field="lastValue" value="${meter.lastValue == null ? '' : escapeHtml(meter.lastValue)}"></label>
        </div>
        <label class="toggle-field"><input type="checkbox" data-field="enabled" ${meter.enabled ? 'checked' : ''}> Показывать на главном экране</label>
      </details>
    `;
  }).join('');
}

function readSettingsForm() {
  const settings = {
    ...state.settings,
    apartment: el.setApartment.value.trim(),
    name: el.setName.value.trim(),
    tszhEmail: el.setTszhEmail.value.trim(),
    emailSubject: el.setEmailSubject.value.trim(),
    emailHeader: el.setEmailHeader.value,
    emailFooter: el.setEmailFooter.value,
    peAccount: el.setPeAccount.value.replace(/\D/g, ''),
  };

  if (settings.tszhEmail && !isValidEmail(settings.tszhEmail)) {
    throw new Error('Email ТСЖ выглядит некорректно');
  }
  if (settings.peAccount && !/^\d{10,11}$/.test(settings.peAccount)) {
    throw new Error('Лицевой счёт должен состоять из 10–11 цифр');
  }

  const meters = state.meters.map((meter) => ({ ...meter }));
  for (const details of el.meterSettings.querySelectorAll('details[data-meter-id]')) {
    const meter = meters.find((item) => item.id === details.dataset.meterId);
    if (!meter) continue;
    const field = (name) => details.querySelector(`[data-field="${name}"]`);
    const label = field('label').value.trim();
    if (!label) throw new Error('Название счётчика не может быть пустым');
    const digits = Number(field('digits').value);
    const maxMonthly = Number(field('maxMonthly').value);
    if (!Number.isFinite(digits) || digits < 3 || digits > 8) throw new Error(`«${label}»: количество цифр должно быть 3–8`);
    if (!Number.isFinite(maxMonthly) || maxMonthly <= 0) throw new Error(`«${label}»: лимит расхода должен быть больше нуля`);
    const lastRaw = digitsOnly(field('lastValue').value);
    meter.label = label;
    meter.digits = Math.round(digits);
    meter.maxMonthly = maxMonthly;
    meter.enabled = field('enabled').checked;
    meter.lastValue = lastRaw ? Number(lastRaw) : null;
    if (digitsOnly(meter.draft).length > meter.digits) {
      meter.draft = digitsOnly(meter.draft).slice(0, meter.digits);
    }
  }

  return { settings, meters };
}

function handleSettingsSubmit(event) {
  event.preventDefault();
  try {
    const { settings, meters } = readSettingsForm();
    const oldAccount = state.settings.peAccount;
    state.settings = settings;
    state.meters = meters;
    if (oldAccount !== settings.peAccount) {
      state.settings.peAddress = '';
      state.settings.peMeterType = '';
      state.settings.peMeterNumber = '';
      state.settings.peTariffs = [];
      state.settings.peCheckedAt = null;
      for (const meter of state.meters.filter((meter) => meter.group === 'electricity')) {
        meter.lastValue = null;
        meter.draft = '';
        meter.draftAt = null;
      }
    }
    saveStateSafe();
    closeSettings();
    renderAll();
    showToast('Настройки сохранены');
  } catch (error) {
    showToast(error.message, 'error', 6000);
  }
}

async function peLookup() {
  const account = el.setPeAccount.value.replace(/\D/g, '');
  if (!/^\d{10,11}$/.test(account)) {
    showToast('Введите лицевой счёт из 10–11 цифр', 'error');
    return;
  }
  el.peLookupBtn.disabled = true;
  el.peLookupBtn.textContent = 'Проверяю…';
  el.peLookupResult.hidden = false;
  el.peLookupResult.className = 'lookup-result';
  el.peLookupResult.innerHTML = '<span class="spinner"></span> Запрашиваю форму на сайте…';
  try {
    const form = await peLookupFn(account);
    state.settings.peAccount = account;
    state.settings.peAddress = form.address;
    state.settings.peMeterType = form.meterType;
    state.settings.peMeterNumber = form.meterNumber;
    state.settings.peTariffs = form.tariffs;
    state.settings.peCheckedAt = new Date().toISOString();
    for (const meter of state.meters.filter((item) => item.group === 'electricity' && item.tariff)) {
      const row = form.tariffs.find((item) => item.tariff === meter.tariff);
      if (row) {
        meter.lastValue = row.previousValue;
        const input = el.meterSettings.querySelector(`details[data-meter-id="${meter.id}"] [data-field="lastValue"]`);
        if (input) input.value = String(row.previousValue);
      }
    }
    saveStateSafe();
    renderPeLookupResult(form);
    renderMeters();
    renderStatus();
    showToast('Счёт найден. Проверка ничего не отправила.');
  } catch (error) {
    el.peLookupResult.hidden = false;
    el.peLookupResult.className = 'lookup-result is-error';
    el.peLookupResult.textContent = error.message || 'Не удалось проверить счёт';
    showToast(error.message || 'Не удалось проверить счёт', 'error', 6000);
  } finally {
    el.peLookupBtn.disabled = false;
    el.peLookupBtn.textContent = 'Проверить счёт';
  }
}

function renderPeLookupResult(form = null) {
  if (form) {
    const rows = form.tariffs.map((row) => `<li><span>${escapeHtml(row.tariff)} ${escapeHtml(row.label)}</span><span class="value">${escapeHtml(formatPeValue(row.previousValue))}</span></li>`).join('');
    el.peLookupResult.hidden = false;
    el.peLookupResult.className = 'lookup-result';
    el.peLookupResult.innerHTML = `
      <h4>Счёт найден</h4>
      <p>${escapeHtml(form.address || 'Адрес не указан')}</p>
      <p>${escapeHtml(form.meterType)}${form.meterNumber ? ` · №${escapeHtml(form.meterNumber)}` : ''}</p>
      <ul class="review-list">${rows}</ul>
      <p class="hint">Проверка не отправляет показания. Предыдущие значения подставлены в счётчики.</p>
    `;
    return;
  }
  if (state.settings.peAddress || state.settings.peTariffs?.length) {
    const rows = (state.settings.peTariffs || []).map((row) => `<li><span>${escapeHtml(row.tariff)} ${escapeHtml(row.label)}</span><span class="value">${escapeHtml(formatPeValue(row.previousValue))}</span></li>`).join('');
    el.peLookupResult.hidden = false;
    el.peLookupResult.className = 'lookup-result';
    el.peLookupResult.innerHTML = `
      <h4>Сохранённый счёт</h4>
      <p>${escapeHtml(state.settings.peAddress || 'Адрес не указан')}</p>
      <p>${escapeHtml(state.settings.peMeterType)}${state.settings.peMeterNumber ? ` · №${escapeHtml(state.settings.peMeterNumber)}` : ''}</p>
      <ul class="review-list">${rows}</ul>
    `;
    return;
  }
  el.peLookupResult.hidden = true;
  el.peLookupResult.innerHTML = '';
}

async function exportData() {
  const json = JSON.stringify(state, null, 2);
  const fileName = `counter-backup-${formatDate(new Date()).replace(/\./g, '-')}.json`;
  const file = new File([json], fileName, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Резервная копия «Показания»' });
      return;
    } catch (error) {
      if (error?.name === 'AbortError') return;
    }
  }
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  showToast('Файл экспорта сформирован');
}

function downloadReminderIcs() {
  const now = new Date();
  let start = new Date(now.getFullYear(), now.getMonth(), 23, 9, 0, 0);
  if (start <= now) start = new Date(now.getFullYear(), now.getMonth() + 1, 23, 9, 0, 0);
  const end = new Date(start.getTime() + 15 * 60 * 1000);
  const formatIcs = (date) => {
    const pad = (value) => String(value).padStart(2, '0');
    return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}T${pad(date.getHours())}${pad(date.getMinutes())}00`;
  };
  const stamp = `${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')}`;
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Counter PWA//RU',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    'UID:counter-reminder@local',
    `DTSTAMP:${stamp}`,
    `DTSTART:${formatIcs(start)}`,
    `DTEND:${formatIcs(end)}`,
    'RRULE:FREQ=MONTHLY;BYMONTHDAY=23',
    'SUMMARY:Передать показания счётчиков',
    'DESCRIPTION:Откройте «Показания», сфотографируйте счётчики и отправьте данные.',
    'BEGIN:VALARM',
    'TRIGGER:-PT15M',
    'ACTION:DISPLAY',
    'DESCRIPTION:Передать показания счётчиков',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'counter-reminder.ics';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  showToast('Файл напоминания сформирован — откройте его в Календаре');
}

function importData(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result || ''));
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.meters)) {
        throw new Error('Это не файл резервной копии');
      }
      if (!window.confirm('Заменить все текущие данные данными из файла?')) return;
      state = mergeState(createDefaultState(), parsed);
      if (!saveStateSafe()) return;
      window.location.reload();
    } catch (error) {
      showToast(error.message || 'Не удалось прочитать файл', 'error', 6000);
    }
  };
  reader.onerror = () => showToast('Не удалось прочитать файл', 'error');
  reader.readAsText(file);
}

function resetAll() {
  if (!window.confirm('Удалить все настройки, историю и черновики?')) return;
  if (!window.confirm('Точно удалить? Восстановить можно только из экспорта.')) return;
  resetState(STATE_KEY);
  window.location.reload();
}

function openPhoto(meterId) {
  const photo = photos.get(meterId);
  if (!photo) return;
  el.photoViewerImg.src = photo.cropUrl || photo.url;
  el.photoViewer.hidden = false;
  updateBodyLock();
}

function setCropPreview(meterId, canvas) {
  const photo = photos.get(meterId);
  if (!photo || !canvas) return;
  canvas.toBlob((blob) => {
    if (!blob) return;
    if (photo.cropUrl) URL.revokeObjectURL(photo.cropUrl);
    photo.cropUrl = URL.createObjectURL(blob);
    restoreThumb(meterId);
  }, 'image/jpeg', 0.9);
}

function closePhoto() {
  el.photoViewer.hidden = true;
  el.photoViewerImg.removeAttribute('src');
  updateBodyLock();
}

/* ---------- Кадр и поворот ---------- */

async function fileToCropCanvas(file, maxSide = 2600) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    bitmap = await new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => {
        URL.revokeObjectURL(url);
        resolve(image);
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Не удалось открыть фото. Формат не поддерживается?'));
      };
      image.src = url;
    });
  }
  const width = bitmap.width || bitmap.naturalWidth;
  const height = bitmap.height || bitmap.naturalHeight;
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  if (typeof bitmap.close === 'function') bitmap.close();
  return canvas;
}

function rotateCanvas(source, degrees) {
  const normalized = ((Number(degrees) % 360) + 360) % 360;
  if (normalized === 0) return source;
  const swapped = normalized === 90 || normalized === 270;
  const canvas = document.createElement('canvas');
  canvas.width = swapped ? source.height : source.width;
  canvas.height = swapped ? source.width : source.height;
  const context = canvas.getContext('2d');
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate((normalized * Math.PI) / 180);
  context.drawImage(source, -source.width / 2, -source.height / 2);
  return canvas;
}

function cropCellsFor(meter) {
  const desired = Number(meter.digits) || 5;
  if (meter.group === 'water') return Math.min(10, Math.max(2, desired + 3));
  return Math.min(9, Math.max(2, desired + 1));
}

async function openCropEditor(meterId, file) {
  const meter = getMeter(state, meterId);
  if (!meter || !file) return;
  if (!el.reviewModal.hidden) closeReview();
  if (!el.settingsModal.hidden) closeSettings();
  if (cropState) closeCropEditor();
  let source;
  try {
    source = await fileToCropCanvas(file);
  } catch (error) {
    showToast(error.message || 'Не удалось открыть фото', 'error', 6000);
    return;
  }
  const rotation = ((Number(state.settings.photoRotation) || 0) % 360 + 360) % 360;
  const cells = cropCellsFor(meter);
  cropState = {
    meterId,
    file,
    sourceCanvas: source,
    rotatedCanvas: rotateCanvas(source, rotation),
    rotation,
    scale: 1,
    fitScale: 1,
    tx: 0,
    ty: 0,
    viewW: 0,
    viewH: 0,
    dpr: 1,
    frame: { x: 0, y: 0, w: 1, h: 1 },
    cells,
  };
  cropBusy = false;
  el.cropTitle.textContent = `Кадр · ${meter.label}`;
  el.cropHelp.textContent = meter.group === 'water'
    ? `Рамка: ${cells} цифр (${meter.digits} чёрных + ${cells - meter.digits} красных). Совместите окно; если OCR ошибётся — введите вручную, кроп останется миниатюрой.`
    : `Рамка: ${cells} цифр (${meter.digits} целых + ${cells - meter.digits} дробных). 7-сегментный дисплей читается хуже — проверьте цифры.`;
  el.cropGrid.innerHTML = Array.from({ length: cells }, () => '<span></span>').join('');
  el.cropGrid.style.gridTemplateColumns = `repeat(${cells}, 1fr)`;
  el.cropOcrBtn.disabled = false;
  el.cropOcrBtn.textContent = 'Распознать';
  openModal(el.cropModal);
  requestAnimationFrame(() => setupCropViewport(true));
}

function closeCropEditor() {
  el.cropModal.hidden = true;
  cropState = null;
  cropBusy = false;
  cropDrag = null;
  updateBodyLock();
}

function setupCropViewport(reset = false, attempt = 0) {
  if (!cropState) return;
  const rect = el.cropViewport.getBoundingClientRect();
  if (rect.width < 20 || rect.height < 20) {
    if (attempt < 6) requestAnimationFrame(() => setupCropViewport(reset, attempt + 1));
    return;
  }
  const dpr = Math.min(2.5, window.devicePixelRatio || 1);
  cropState.viewW = rect.width;
  cropState.viewH = rect.height;
  cropState.dpr = dpr;
  el.cropCanvas.width = Math.max(1, Math.round(rect.width * dpr));
  el.cropCanvas.height = Math.max(1, Math.round(rect.height * dpr));

  const meterGroup = getMeter(state, cropState.meterId)?.group;
  const frameAspect = meterGroup === 'water' ? 4.6 : 3.7;
  let frameWidth = Math.min(rect.width * 0.84, 640);
  let frameHeight = frameWidth / frameAspect;
  if (frameHeight > rect.height * 0.55) {
    frameHeight = rect.height * 0.55;
    frameWidth = frameHeight * frameAspect;
  }
  const frame = {
    x: (rect.width - frameWidth) / 2,
    y: (rect.height - frameHeight) / 2,
    w: frameWidth,
    h: frameHeight,
  };
  cropState.frame = frame;
  el.cropFrame.style.left = `${frame.x}px`;
  el.cropFrame.style.top = `${frame.y}px`;
  el.cropFrame.style.width = `${frame.w}px`;
  el.cropFrame.style.height = `${frame.h}px`;

  if (reset) {
    fitCrop();
  } else {
    clampCropPan();
    renderCrop();
  }
}

function fitCrop() {
  if (!cropState) return;
  const rotated = cropState.rotatedCanvas;
  const fit = Math.min(cropState.viewW / rotated.width, cropState.viewH / rotated.height) * 0.96;
  cropState.fitScale = fit;
  cropState.scale = fit;
  cropState.tx = (cropState.viewW - rotated.width * fit) / 2;
  cropState.ty = (cropState.viewH - rotated.height * fit) / 2;
  clampCropPan();
  renderCrop();
}

function clampCropPan() {
  if (!cropState) return;
  const { rotatedCanvas, scale, frame } = cropState;
  const width = rotatedCanvas.width * scale;
  const height = rotatedCanvas.height * scale;
  if (width <= frame.w) {
    cropState.tx = frame.x + (frame.w - width) / 2;
  } else {
    cropState.tx = Math.min(frame.x, Math.max(frame.x + frame.w - width, cropState.tx));
  }
  if (height <= frame.h) {
    cropState.ty = frame.y + (frame.h - height) / 2;
  } else {
    cropState.ty = Math.min(frame.y, Math.max(frame.y + frame.h - height, cropState.ty));
  }
}

function renderCrop() {
  if (!cropState) return;
  const { dpr, viewW, viewH, rotatedCanvas, scale, tx, ty } = cropState;
  const context = el.cropCanvas.getContext('2d');
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  context.clearRect(0, 0, viewW, viewH);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(rotatedCanvas, tx, ty, rotatedCanvas.width * scale, rotatedCanvas.height * scale);
}

function setCropRotation(degrees) {
  if (!cropState) return;
  const normalized = ((Number(degrees) % 360) + 360) % 360;
  cropState.rotation = normalized;
  cropState.rotatedCanvas = rotateCanvas(cropState.sourceCanvas, normalized);
  state.settings.photoRotation = normalized;
  saveStateSafe();
  setupCropViewport(true);
}

function zoomCrop(factor) {
  if (!cropState) return;
  const frame = cropState.frame;
  const cx = frame.x + frame.w / 2;
  const cy = frame.y + frame.h / 2;
  const minScale = cropState.fitScale || 0.01;
  const nextScale = Math.min(minScale * 12, Math.max(minScale, cropState.scale * factor));
  const ratio = nextScale / cropState.scale;
  cropState.tx = cx - (cx - cropState.tx) * ratio;
  cropState.ty = cy - (cy - cropState.ty) * ratio;
  cropState.scale = nextScale;
  clampCropPan();
  renderCrop();
}

function cropFromView() {
  if (!cropState) return null;
  const { rotatedCanvas, scale, frame, tx, ty } = cropState;
  let rx = (frame.x - tx) / scale;
  let ry = (frame.y - ty) / scale;
  let rw = frame.w / scale;
  let rh = frame.h / scale;
  rx = Math.max(0, Math.min(rotatedCanvas.width - 1, rx));
  ry = Math.max(0, Math.min(rotatedCanvas.height - 1, ry));
  rw = Math.min(rw, rotatedCanvas.width - rx);
  rh = Math.min(rh, rotatedCanvas.height - ry);
  if (rw < 10 || rh < 10) return null;
  const outW = Math.max(800, Math.min(1800, Math.round(rw * 1.6)));
  const outH = Math.max(200, Math.round(outW * (rh / rw)));
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const context = canvas.getContext('2d');
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(rotatedCanvas, rx, ry, rw, rh, 0, 0, outW, outH);
  return canvas;
}

async function runCropOcr() {
  if (!cropState || cropBusy) return;
  const meter = getMeter(state, cropState.meterId);
  const crop = cropFromView();
  if (!meter || !crop) {
    showToast('Не удалось подготовить кадр', 'error');
    return;
  }
  setCropPreview(cropState.meterId, crop);
  cropBusy = true;
  el.cropOcrBtn.disabled = true;
  el.cropOcrBtn.textContent = 'Распознаю…';
  el.cropHelp.textContent = 'Готовлю изображение…';
  try {
    const blob = await new Promise((resolve) => crop.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Не удалось подготовить изображение');
    const file = new File([blob], 'crop.png', { type: 'image/png' });
    const result = await runOcrForMeter(cropState.meterId, file, {
      onProgress: (message) => {
        if (cropState) el.cropHelp.textContent = describeProgress(message);
      },
    });
    if (result?.best) {
      closeCropEditor();
      return;
    }
    if (cropState) {
      el.cropHelp.textContent = 'Не удалось распознать. Измените кадр, поверните фото или введите вручную.';
    }
  } catch (error) {
    if (cropState) {
      el.cropHelp.textContent = error.message || 'Ошибка распознавания. Введите вручную.';
    }
  } finally {
    cropBusy = false;
    if (cropState) {
      el.cropOcrBtn.disabled = false;
      el.cropOcrBtn.textContent = 'Распознать';
    }
  }
}

function cropManualInput() {
  const meterId = cropState?.meterId;
  const crop = cropFromView();
  if (meterId && crop) setCropPreview(meterId, crop);
  closeCropEditor();
  if (!meterId) return;
  const input = meterCard(meterId)?.querySelector('[data-role="input"]');
  if (input) {
    input.focus();
    input.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
}

function handleMeterClick(event) {
  const actionButton = event.target.closest('[data-action]');
  if (!actionButton) return;
  const card = actionButton.closest('[data-meter-id]');
  if (!card) return;
  const meterId = card.dataset.meterId;
  const action = actionButton.dataset.action;
  if (action === 'camera') startCapture(meterId, 'camera');
  if (action === 'gallery') startCapture(meterId, 'gallery');
  if (action === 'view-photo') openPhoto(meterId);
  if (action === 'crop') {
    const photo = photos.get(meterId);
    if (photo) openCropEditor(meterId, photo.file);
    else startCapture(meterId, 'camera');
  }
  if (action === 'candidate') {
    updateMeterDraft(meterId, actionButton.dataset.value, { syncInput: true });
    showToast('Значение из OCR подставлено');
  }
}

function handleReviewClick(event) {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  if (action === 'send-water') sendWaterEmail();
  else if (action === 'share-water') shareWater();
  else if (action === 'confirm-water') confirmWaterSent();
  else if (action === 'cancel-water-email') {
    if (reviewState) {
      reviewState.waterEmailOpened = false;
      renderReview();
    }
  }
  else if (action === 'reload-pe') loadPeForm();
  else if (action === 'send-pe') sendPe();
  else if (action === 'verify-pe') verifyPeAgain();
  else if (action === 'manual-pe') manualConfirmPe();
  else if (action === 'open-pe') openPeForm();
  else if (action === 'copy-pe') copyPeValues();
  else if (action === 'open-settings') openSettings();
  else if (action === 'close-review') closeReview();
}

function bindEvents() {
  el.settingsBtn.addEventListener('click', openSettings);
  el.reviewBtn.addEventListener('click', openReview);

  el.statusCard.addEventListener('click', (event) => {
    if (event.target.closest('[data-action="open-settings"]')) openSettings();
  });

  for (const container of [el.waterMeters, el.electricMeters]) {
    container.addEventListener('input', handleDraftInput);
    container.addEventListener('click', handleMeterClick);
  }

  el.cameraInput.addEventListener('change', () => {
    const meterId = pendingPhoto?.meterId;
    const file = el.cameraInput.files?.[0];
    pendingPhoto = null;
    el.cameraInput.value = '';
    if (meterId && file) handlePhoto(meterId, file);
  });
  el.galleryInput.addEventListener('change', () => {
    const meterId = pendingPhoto?.meterId;
    const file = el.galleryInput.files?.[0];
    pendingPhoto = null;
    el.galleryInput.value = '';
    if (meterId && file) handlePhoto(meterId, file);
  });

  el.reviewContent.addEventListener('click', handleReviewClick);

  document.querySelectorAll('[data-close]').forEach((node) => {
    node.addEventListener('click', () => {
      if (node.dataset.close === 'review') closeReview();
      if (node.dataset.close === 'settings') closeSettings();
      if (node.dataset.close === 'crop') closeCropEditor();
    });
  });

  el.photoViewer.addEventListener('click', closePhoto);

  el.cropRotateBtn.addEventListener('click', () => {
    if (cropState) setCropRotation(cropState.rotation + 90);
  });
  el.cropZoomOutBtn.addEventListener('click', () => zoomCrop(1 / 1.35));
  el.cropZoomInBtn.addEventListener('click', () => zoomCrop(1.35));
  el.cropOcrBtn.addEventListener('click', runCropOcr);
  el.cropManualBtn.addEventListener('click', cropManualInput);
  el.cropCancelBtn.addEventListener('click', closeCropEditor);

  el.cropCanvas.addEventListener('pointerdown', (event) => {
    if (!cropState) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    cropDrag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      tx: cropState.tx,
      ty: cropState.ty,
    };
    try {
      el.cropCanvas.setPointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    event.preventDefault();
  });
  el.cropCanvas.addEventListener('pointermove', (event) => {
    if (!cropState || !cropDrag || event.pointerId !== cropDrag.id) return;
    cropState.tx = cropDrag.tx + (event.clientX - cropDrag.x);
    cropState.ty = cropDrag.ty + (event.clientY - cropDrag.y);
    clampCropPan();
    renderCrop();
  });
  const endCropDrag = (event) => {
    if (!cropDrag || event.pointerId !== cropDrag.id) return;
    cropDrag = null;
    try {
      el.cropCanvas.releasePointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
  };
  el.cropCanvas.addEventListener('pointerup', endCropDrag);
  el.cropCanvas.addEventListener('pointercancel', endCropDrag);
  window.addEventListener('resize', () => {
    if (cropState) setupCropViewport(true);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (!el.photoViewer.hidden) {
      closePhoto();
    } else if (!el.cropModal.hidden) {
      closeCropEditor();
    } else if (!el.reviewModal.hidden) {
      closeReview();
    } else if (!el.settingsModal.hidden) {
      closeSettings();
    }
  });

  el.settingsForm.addEventListener('submit', handleSettingsSubmit);
  el.peLookupBtn.addEventListener('click', peLookup);
  el.exportBtn.addEventListener('click', exportData);
  el.reminderBtn.addEventListener('click', downloadReminderIcs);
  el.importInput.addEventListener('change', () => {
    const file = el.importInput.files?.[0];
    el.importInput.value = '';
    if (file) importData(file);
  });
  el.resetBtn.addEventListener('click', resetAll);
  el.installBtn.addEventListener('click', async () => {
    if (!deferredInstallPrompt) {
      showToast('На iPhone: Поделиться → «На экран "Домой"»');
      return;
    }
    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    if (choice.outcome === 'accepted') showToast('Приложение установлено');
    deferredInstallPrompt = null;
    el.installBtn.hidden = true;
  });

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    el.installBtn.hidden = false;
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    el.installBtn.hidden = true;
    showToast('Приложение установлено');
  });
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (swRefreshing) return;
    swRefreshing = true;
    window.location.reload();
  });
  navigator.serviceWorker
    .register('./sw.js', { scope: './' })
    .catch((error) => console.warn('Service worker не зарегистрирован', error));
}

function init() {
  window.__COUNTER_BUILD = BUILD;
  cacheElements();
  if (DEMO) el.demoBanner.hidden = false;
  renderAll();
  bindEvents();
  registerServiceWorker();
  if (!state.settings.tszhEmail || !state.settings.peAccount) {
    setTimeout(() => {
      if (!state.settings.tszhEmail && !state.settings.peAccount) {
        showToast('Заполните email ТСЖ и лицевой счёт в настройках', 'info', 6000);
      }
    }, 1200);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
