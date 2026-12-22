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
  currentMonthKey,
  addSubmission,
  isSameMonth,
  STORAGE_KEY,
} from './lib/state.js';
import {
  lookupMeasureForm,
  submitAndVerify,
  verifyReadings,
  peFormUrl,
  normalizeProxyUrl,
} from './lib/permenergosbyt.js';
import {
  buildWaterEmail,
  openMailto,
  copyText,
  peClipboardText,
  isValidEmail,
} from './lib/email.js';
import {
  warmUpOcr,
  describeProgress,
  makeOcrVariant,
  recognizeOcrCanvas,
} from './lib/ocr.js';

const ICONS = {
  water: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3S6 9.2 6 14a6 6 0 0 0 12 0c0-4.8-6-11-6-11Z"/><path d="M9.5 14.5a2.6 2.6 0 0 0 2.5 2.5"/></svg>`,
  bolt: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 4.5 14H10l-1 8 9.5-12H13l0-8Z"/></svg>`,
  refresh: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>`,
  external: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6"/><path d="m20 4-8 8"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/></svg>`,
  copy: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>`,
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.2 4.2L19 7"/></svg>`,
  alert: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2.8 20h18.4L12 3Z"/><path d="M12 9v5"/><path d="M12 17.2v.1"/></svg>`,
  arrow: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h15"/><path d="m13 6 6 6-6 6"/></svg>`,
  kitchen: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 10h14v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4v-5Z"/><path d="M3 10h18"/><path d="M3 13h2M19 13h2"/><path d="M9 7c-.6-.8.6-1.2 0-2M14 7c-.6-.8.6-1.2 0-2"/></svg>`,
  bath: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h16v3a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5v-3Z"/><path d="M7 12V6a2 2 0 0 1 4 0"/><path d="M8 20l-1 1.5M16 20l1 1.5"/><path d="M8 8h5"/></svg>`,
  cross: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg>`,
  plane: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><g transform="translate(10.38 12) rotate(20) scale(1.18) translate(-12 -12)"><path d="M21.5 2.5 2.5 10.5l8 3L21.5 2.5Z" fill="currentColor" opacity=".96"/><path d="M21.5 2.5 10.5 13.5 13.5 21.5 21.5 2.5Z" fill="currentColor" opacity=".58"/><path d="M10.5 13.5 21.5 2.5" stroke="rgba(29,78,216,.55)" stroke-width="1" stroke-linecap="round"/></g></svg>`,
  camera: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h3l1.5-2h7L17 7h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="3.2"/></svg>`,
  waterCard: `<svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><defs><linearGradient id="waterCardStroke" x1="8" y1="6" x2="40" y2="42" gradientUnits="userSpaceOnUse"><stop stop-color="#60a5fa"/><stop offset="0.55" stop-color="#38bdf8"/><stop offset="1" stop-color="#fb7185"/></linearGradient></defs><path d="M24 4S8 20.5 8 31a16 16 0 0 0 32 0C40 20.5 24 4 24 4Z" fill="rgba(56,189,248,.10)" stroke="url(#waterCardStroke)" stroke-width="3" stroke-linejoin="round"/><path d="M15.5 31.5a9 9 0 0 0 7.5 8.5" stroke="rgba(255,255,255,.62)" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  boltCard: `<svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><defs><linearGradient id="boltCardStroke" x1="12" y1="4" x2="37" y2="44" gradientUnits="userSpaceOnUse"><stop stop-color="#fde047"/><stop offset="0.55" stop-color="#fbbf24"/><stop offset="1" stop-color="#fb923c"/></linearGradient></defs><path d="M27 3 10 27h11l-2 18 19-25H27V3Z" fill="rgba(251,191,36,.10)" stroke="url(#boltCardStroke)" stroke-width="3" stroke-linejoin="round"/></svg>`,
};

const APP_VERSION = 'v49';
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
let reviewState = null;
let toastTimer = null;
let deferredInstallPrompt = null;
let swRefreshing = false;
let waterPickerState = null;
let waterWheelRaf = null;
let activeTab = 'readings';
let viewMonthDate = null;
let photoState = null;
const WATER_WHEEL_ITEM_HEIGHT = 40;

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
  el.readingsView = document.getElementById('readingsView');
  el.historyView = document.getElementById('historyView');
  el.settingsView = document.getElementById('settingsView');
  el.settingsBar = document.getElementById('settingsBar');
  el.tabBar = document.getElementById('tabBar');
  el.appVersion = document.getElementById('appVersion');
  el.monthTitle = document.getElementById('monthTitle');
  el.prevMonthBtn = document.getElementById('prevMonthBtn');
  el.nextMonthBtn = document.getElementById('nextMonthBtn');
  el.waterMeters = document.getElementById('waterMeters');
  el.electricMeters = document.getElementById('electricMeters');
  el.historyList = document.getElementById('historyList');
  el.toast = document.getElementById('toast');
  el.reviewModal = document.getElementById('reviewModal');
  el.reviewTitle = document.getElementById('reviewTitle');
  el.reviewContent = document.getElementById('reviewContent');
  el.waterPickerModal = document.getElementById('waterPickerModal');
  el.waterPickerTitle = document.getElementById('waterPickerTitle');
  el.waterPickerWheel = document.getElementById('waterPickerWheel');
  el.waterPickerCancel = document.getElementById('waterPickerCancel');
  el.waterPickerDone = document.getElementById('waterPickerDone');
  el.photoModal = document.getElementById('photoModal');
  el.photoContent = document.getElementById('photoContent');
  el.photoStage = document.getElementById('photoStage');
  el.photoVideo = document.getElementById('photoVideo');
  el.photoSnapshot = document.getElementById('photoSnapshot');
  el.photoGuide = document.getElementById('photoGuide');
  el.photoCanvas = document.getElementById('photoCanvas');
  el.photoMessage = document.getElementById('photoMessage');
  el.photoResult = document.getElementById('photoResult');
  el.photoActions = document.getElementById('photoActions');
  el.settingsForm = document.getElementById('settingsForm');
  el.settingsVersion = document.getElementById('settingsVersion');
  el.setApartment = document.getElementById('setApartment');
  el.setName = document.getElementById('setName');
  el.setTszhEmail = document.getElementById('setTszhEmail');
  el.setEmailSubject = document.getElementById('setEmailSubject');
  el.setEmailHeader = document.getElementById('setEmailHeader');
  el.setEmailFooter = document.getElementById('setEmailFooter');
  el.setPeAccount = document.getElementById('setPeAccount');
  el.setPeProxyUrl = document.getElementById('setPeProxyUrl');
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
  const locked = !el.reviewModal.hidden || !el.waterPickerModal.hidden || !el.photoModal.hidden;
  document.body.classList.toggle('modal-open', locked);
}

function currentMonthStart() {
  return monthStart(new Date());
}

function isViewingCurrentMonth() {
  const current = currentMonthStart();
  return viewMonthDate.getFullYear() === current.getFullYear()
    && viewMonthDate.getMonth() === current.getMonth();
}

function earliestSubmissionMonth() {
  let earliest = null;
  for (const submission of state.submissions || []) {
    const date = new Date(submission?.at);
    if (Number.isNaN(date.getTime())) continue;
    const start = monthStart(date);
    if (!earliest || start.getTime() < earliest.getTime()) earliest = start;
  }
  return earliest;
}

function historyFloorMonth() {
  const current = currentMonthStart();
  const fallback = addMonths(current, -24);
  const earliest = earliestSubmissionMonth();
  return earliest && earliest.getTime() < fallback.getTime() ? earliest : fallback;
}

function monthNavState() {
  const current = currentMonthStart();
  const floor = historyFloorMonth();
  return {
    canPrev: addMonths(viewMonthDate, -1).getTime() >= floor.getTime(),
    canNext: viewMonthDate.getTime() < current.getTime(),
  };
}

function shiftViewMonth(delta) {
  const current = currentMonthStart();
  const floor = historyFloorMonth();
  let next = addMonths(viewMonthDate, delta);
  if (next.getTime() > current.getTime()) next = current;
  if (next.getTime() < floor.getTime()) next = floor;
  if (next.getTime() === viewMonthDate.getTime()) return;
  viewMonthDate = next;
  renderAll();
}

function renderHeader() {
  const now = new Date();
  if (activeTab === 'history') {
    el.monthTitle.textContent = 'История';
    el.headerSubtitle.textContent = 'Отправки показаний';
  } else if (activeTab === 'settings') {
    el.monthTitle.textContent = 'Настройки';
    el.headerSubtitle.textContent = 'Квартира, счётчики и данные';
  } else {
    const titleDate = new Date(viewMonthDate.getFullYear(), viewMonthDate.getMonth(), now.getDate());
    el.monthTitle.textContent = new Intl.DateTimeFormat('ru-RU', {
      day: 'numeric',
      month: 'long',
    }).format(titleDate);
    if (!isViewingCurrentMonth()) {
      el.headerSubtitle.textContent = 'история';
    } else {
      const deadline = deadlineInfo(state, now);
      el.headerSubtitle.textContent = deadline.passed
        ? 'дедлайн прошёл'
        : `приём до ${deadline.label}`;
    }
  }
  const nav = monthNavState();
  const showNav = activeTab === 'readings';
  el.prevMonthBtn.style.visibility = showNav ? '' : 'hidden';
  el.nextMonthBtn.style.visibility = showNav ? '' : 'hidden';
  el.prevMonthBtn.disabled = !nav.canPrev;
  el.nextMonthBtn.disabled = !nav.canNext;
}

function findSubmissionValueForMeter(meterId, monthDate, { before = false } = {}) {
  const start = monthStart(monthDate);
  let bestTime = -Infinity;
  let value = null;
  for (const submission of state.submissions || []) {
    if (!submission?.values || !Object.prototype.hasOwnProperty.call(submission.values, meterId)) continue;
    const submitted = Number(submission.values[meterId]);
    if (!Number.isFinite(submitted)) continue;
    const date = new Date(submission.at);
    if (Number.isNaN(date.getTime())) continue;
    const subStart = monthStart(date);
    const matches = before ? subStart.getTime() < start.getTime() : subStart.getTime() === start.getTime();
    if (!matches) continue;
    if (date.getTime() > bestTime) {
      bestTime = date.getTime();
      value = submitted;
    }
  }
  return value;
}

function historicalDataForMeter(meter) {
  return {
    previous: findSubmissionValueForMeter(meter.id, viewMonthDate, { before: true }),
    current: findSubmissionValueForMeter(meter.id, viewMonthDate),
  };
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

function meterUnit(meter) {
  return meter.group === 'water' ? 'м³' : 'кВт·ч';
}

function isMeterUpdated(meter) {
  if (!String(meter.draft || '').length) return false;
  const result = validateReading(meter, meter.draft);
  if (!result.ok) return false;
  if (meter.lastValue != null && result.value === meter.lastValue) return false;
  return true;
}

function syncDraftWithPrevious(meter, previousValueBefore) {
  const oldPrev = previousValueBefore == null ? '' : formatReading(meter, previousValueBefore);
  const newPrev = meter.lastValue == null ? '' : formatReading(meter, meter.lastValue);
  const draftNorm = formatReading(meter, meter.draft);
  const before = meter.draft;

  if (!before || draftNorm === oldPrev) {
    meter.draft = newPrev;
    meter.draftAt = null;
  } else if (draftNorm !== before) {
    meter.draft = draftNorm;
  }
  return meter.draft !== before;
}

function prefillDrafts() {
  let changed = false;
  for (const meter of enabledMeters(state)) {
    if (meter.lastValue != null) {
      const previous = formatReading(meter, meter.lastValue);
      const draftNorm = formatReading(meter, meter.draft);
      if (!meter.draft || draftNorm === previous) {
        if (meter.draft !== previous) {
          meter.draft = previous;
          changed = true;
        }
        if (meter.draftAt !== null) {
          meter.draftAt = null;
          changed = true;
        }
        continue;
      }
    }
    const normalized = formatReading(meter, meter.draft);
    if (normalized !== meter.draft) {
      meter.draft = normalized;
      changed = true;
    }
  }
  if (changed) saveStateSafe();
}

function monthTitle(date) {
  const value = new Intl.DateTimeFormat('ru-RU', { month: 'long' }).format(date);
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function monthStart(date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addMonths(date, delta) {
  return new Date(date.getFullYear(), date.getMonth() + delta, 1);
}

function latestSubmissionMonthForMeter(meter) {
  if (meter.lastValue == null) return null;
  const target = Number(meter.lastValue);
  for (const submission of state.submissions || []) {
    if (!submission?.values || !Object.prototype.hasOwnProperty.call(submission.values, meter.id)) continue;
    const submitted = Number(submission.values[meter.id]);
    if (!Number.isFinite(submitted) || Math.abs(submitted - target) > 1e-9) continue;
    const date = new Date(submission.at);
    if (Number.isNaN(date.getTime())) continue;
    return monthStart(date);
  }
  return null;
}

function meterMonthCaptions(meter, now = new Date()) {
  const currentMonth = monthStart(now);
  const previousMonth = latestSubmissionMonthForMeter(meter) || addMonths(currentMonth, -1);
  const currentPeriod = previousMonth.getTime() === currentMonth.getTime()
    ? addMonths(currentMonth, 1)
    : currentMonth;
  return {
    previous: monthTitle(previousMonth),
    current: monthTitle(currentPeriod),
  };
}

function meterToneClass(meter) {
  if (meter.group !== 'water') return 'is-electricity';
  const label = String(meter.label || '').toLowerCase();
  const isHot = /гвс|горяч|hot/i.test(`${meter.id} ${label}`);
  return isHot ? 'is-hot-water' : 'is-cold-water';
}

function isNightElectricity(meter) {
  if (meter.group !== 'electricity') return false;
  const tariff = String(meter.tariff || '').toUpperCase();
  const label = String(meter.label || '').toLowerCase();
  return tariff.includes('T2') || /ночь|ночн|night/.test(label);
}

function deltaDisplayInfo(delta) {
  if (delta == null || delta === 0) {
    return { text: '0', className: 'meter-delta is-zero delta-d1' };
  }
  const text = `${delta > 0 ? '+' : ''}${delta}`;
  const digits = String(Math.abs(delta)).length;
  const sizeClass = digits <= 1 ? 'delta-d1' : digits === 2 ? 'delta-d2' : digits === 3 ? 'delta-d3' : 'delta-d4';
  return {
    text,
    className: `meter-delta ${sizeClass}${delta < 0 ? ' is-negative' : ''}`,
  };
}

function meterRoom(meter) {
  if (meter.group !== 'water') return null;
  const label = String(meter.label || '').toLowerCase();
  if (/кух|kitchen/.test(label)) return 'kitchen';
  if (/ван|bath|душ/.test(label)) return 'bath';
  if (/_1$/.test(meter.id)) return 'kitchen';
  if (/_2$/.test(meter.id)) return 'bath';
  return null;
}

function waterOptionValues(meter) {
  const previous = Number(meter.lastValue);
  const max = 10 ** (Number(meter.digits) || 5) - 1;
  const start = Math.max(0, Math.min(max, Math.round(previous)));
  const end = Math.min(max, start + 10);
  const values = [];
  for (let value = start; value <= end; value += 1) values.push(String(value));
  const selected = meter.draft ? formatReading(meter, meter.draft) : String(start);
  if (selected && !values.includes(selected)) {
    values.push(selected);
    values.sort((a, b) => Number(a) - Number(b));
  }
  return { values, selected };
}

function currentControlHtml(meter) {
  const isWater = meter.group === 'water';
  const current = meter.draft ? formatReading(meter, meter.draft) : '';
  const label = escapeHtml(meter.label);
  if (isWater && meter.lastValue != null) {
    const selected = meter.draft ? formatReading(meter, meter.draft) : formatReading(meter, meter.lastValue);
    return `<span class="water-select-wrap"><button class="water-select" type="button" data-role="input" data-picker="water" data-value="${escapeHtml(selected)}" aria-label="Текущее показание: ${label}. Нажмите, чтобы выбрать из барабана">${escapeHtml(selected)}</button></span>`;
  }
  const className = isWater ? 'water-input' : 'elec-input';
  return `<input class="${className}" data-role="input" type="text" inputmode="numeric" autocomplete="off" spellcheck="false" value="${escapeHtml(current)}" placeholder="—" aria-label="Текущее показание: ${label}">`;
}

function refreshCurrentControl(card, meter) {
  const container = card.querySelector('[data-role="current-control"]');
  if (!container) return;
  container.innerHTML = currentControlHtml(meter);
}

function previousMonthCaption() {
  return monthTitle(addMonths(monthStart(viewMonthDate), -1)).toLowerCase();
}

function meterRowTitle(meter) {
  if (meter.group === 'water') {
    const room = meterRoom(meter);
    const roomLabel = room === 'kitchen' ? 'Кухня' : room === 'bath' ? 'Ванная' : '';
    const waterType = meterToneClass(meter) === 'is-hot-water' ? 'горячая' : 'холодная';
    return roomLabel ? `${roomLabel} · ${waterType}` : meter.label;
  }
  if (meter.group === 'electricity') {
    const tariff = String(meter.tariff || '').toUpperCase();
    const label = String(meter.label || '').toLowerCase();
    if (isNightElectricity(meter)) return 'Ночной';
    if (tariff.includes('T1') || /день|днев|day/.test(label)) return 'Дневной';
    return meter.label;
  }
  return meter.label;
}

function meterDisplayContext(meter, historical) {
  const currentSubmission = findSubmissionValueForMeter(meter.id, viewMonthDate);
  const previousSubmission = findSubmissionValueForMeter(meter.id, viewMonthDate, { before: true });
  if (historical) {
    return {
      previousValue: previousSubmission,
      currentValue: currentSubmission,
      submitted: currentSubmission != null,
    };
  }
  if (currentSubmission != null) {
    return {
      previousValue: previousSubmission,
      currentValue: currentSubmission,
      submitted: true,
    };
  }
  return {
    previousValue: previousSubmission != null ? previousSubmission : meter.lastValue,
    currentValue: meter.draft ? formatReading(meter, meter.draft) : (meter.lastValue == null ? '' : formatReading(meter, meter.lastValue)),
    submitted: false,
  };
}

function createMeterCard(meter, { historical = false } = {}) {
  const isWater = meter.group === 'water';
  const context = meterDisplayContext(meter, historical);
  const title = meterRowTitle(meter);
  const prevLineValue = context.previousValue == null
    ? '—'
    : formatReading(meter, context.previousValue);
  const prevLine = `${prevLineValue} ${meterUnit(meter)} (${previousMonthCaption()})`;
  const currentControl = historical
    ? `<input class="${isWater ? 'water-input' : 'elec-input'}" data-role="input" type="text" value="${escapeHtml(context.currentValue == null ? '' : formatReading(meter, context.currentValue))}" placeholder="—" disabled tabindex="-1" aria-label="Текущее показание: ${escapeHtml(meter.label)}">`
    : currentControlHtml(meter);
  const delta = historical && context.currentValue != null && context.previousValue != null
    ? context.currentValue - context.previousValue
    : 0;
  const deltaInfo = deltaDisplayInfo(historical ? delta : 0);
  const periodClass = meter.group === 'electricity'
    ? (isNightElectricity(meter) ? ' is-night' : ' is-day')
    : '';
  const canPhoto = !historical;
  const card = document.createElement('article');
  card.className = `meter-row ${meterToneClass(meter)}${periodClass}${historical ? ' is-historical' : ''}`;
  card.dataset.meterId = meter.id;
  card.innerHTML = `
    <div class="meter-row-info">
      <div class="meter-row-headline">
        <div class="meter-row-name">${escapeHtml(title)}</div>
        ${canPhoto ? `<button class="photo-btn" type="button" data-photo-meter="${escapeHtml(meter.id)}" aria-label="Распознать по фото: ${escapeHtml(meter.label)}">${icon('camera')}</button>` : ''}
      </div>
      <div class="meter-prev-line">${escapeHtml(prevLine)}</div>
      <div class="meter-row-warning" data-role="warning"></div>
    </div>
    <div class="meter-row-value">
      <div class="meter-value-box">
        <div class="meter-reading-area" data-role="current-control">${currentControl}</div>
        <span class="meter-value-divider" aria-hidden="true"></span>
        <span class="${deltaInfo.className}" data-role="delta">${escapeHtml(deltaInfo.text)}</span>
      </div>
    </div>
  `;
  return card;
}

function createMeterCardGroup(type, meters, { historical = false } = {}) {
  const card = document.createElement('article');
  card.className = `meter-card ${type === 'water' ? 'water-card' : 'electricity-card'}`;
  const title = type === 'water' ? 'Вода' : 'Электроэнергия';
  const iconSvg = type === 'water' ? icon('waterCard') : icon('boltCard');
  let actionHtml;
  if (historical) {
    const sent = Boolean(latestSubmissionForMonthType(type, viewMonthDate));
    const statusLabel = sent ? `${title}: отправлено` : `${title}: не отправлено`;
    actionHtml = `<span class="meter-card-status ${sent ? 'is-sent' : 'is-unsent'}" role="img" aria-label="${escapeHtml(statusLabel)}">${icon(sent ? 'check' : 'cross')}</span>`;
  } else {
    actionHtml = `<button class="meter-card-action" type="button" data-send-type="${type}" aria-label="Отправить показания: ${escapeHtml(title.toLowerCase())}">${icon('plane')}</button>`;
  }
  card.innerHTML = `
    <div class="meter-card-head">
      <span class="meter-card-icon" aria-hidden="true">${iconSvg}</span>
      <h2 class="meter-card-title">${escapeHtml(title)}</h2>
      ${actionHtml}
    </div>
    <div class="meter-card-rows"></div>
  `;
  const rows = card.querySelector('.meter-card-rows');
  for (const meter of meters) rows.appendChild(createMeterCard(meter, { historical }));
  return card;
}

function renderMeters() {
  el.waterMeters.innerHTML = '';
  el.electricMeters.innerHTML = '';
  const historical = !isViewingCurrentMonth();
  for (const group of ['water', 'electricity']) {
    const container = group === 'water' ? el.waterMeters : el.electricMeters;
    const meters = enabledMeters(state, group);
    if (!meters.length) {
      container.innerHTML = '<div class="empty">Нет включённых счётчиков. Включите их в настройках.</div>';
      continue;
    }
    const submitted = Boolean(latestSubmissionForMonthType(group, viewMonthDate));
    const locked = historical || submitted;
    container.appendChild(createMeterCardGroup(group, meters, { historical: locked }));
  }
  if (!historical) {
    for (const meter of enabledMeters(state)) {
      const card = meterCard(meter.id);
      if (card && !card.classList.contains('is-historical')) updateCardVisuals(meter.id);
    }
  }
}

function meterCard(id) {
  return el.waterMeters.querySelector(`[data-meter-id="${id}"]`)
    || el.electricMeters.querySelector(`[data-meter-id="${id}"]`);
}

function submissionMatchesType(submission, type) {
  if (submission?.type !== type) return false;
  if (type === 'water') return submission.water?.email === 'confirmed';
  if (type === 'electricity') return ['verified', 'manual'].includes(submission.pe?.status);
  return true;
}

function latestSubmissionForMonthType(type, monthDate) {
  const key = currentMonthKey(monthDate);
  let best = null;
  let bestTime = -Infinity;
  for (const submission of state.submissions || []) {
    if (!submissionMatchesType(submission, type)) continue;
    const date = new Date(submission.at);
    if (Number.isNaN(date.getTime())) continue;
    if (currentMonthKey(date) !== key) continue;
    if (date.getTime() > bestTime) {
      bestTime = date.getTime();
      best = submission;
    }
  }
  return best;
}

function currentPreviousValue(meter) {
  const previousSubmission = findSubmissionValueForMeter(meter.id, viewMonthDate, { before: true });
  return previousSubmission != null ? previousSubmission : meter.lastValue;
}

function updateCardVisuals(id) {
  const meter = getMeter(state, id);
  const card = meterCard(id);
  if (!meter || !card || !isViewingCurrentMonth()) return;

  const input = card.querySelector('[data-role="input"]');
  const draftValue = meter.draft ? formatReading(meter, meter.draft) : '';
  if (input) {
    if (input.tagName === 'BUTTON') {
      const text = draftValue || '—';
      if (input.textContent !== text) input.textContent = text;
      if (input.dataset.value !== draftValue) input.dataset.value = draftValue;
    } else if (document.activeElement !== input && input.value !== draftValue) {
      input.value = draftValue;
    }
  }

  const warning = card.querySelector('[data-role="warning"]');
  const deltaEl = card.querySelector('[data-role="delta"]');
  card.classList.remove('is-warning', 'is-invalid');
  warning.className = 'meter-row-warning';
  warning.textContent = '';
  if (deltaEl) {
    const zero = deltaDisplayInfo(0);
    deltaEl.className = zero.className;
    deltaEl.textContent = zero.text;
  }

  if (!String(meter.draft || '').length) return;

  const result = validateReading(meter, meter.draft);
  if (!result.ok) {
    card.classList.add('is-invalid');
    warning.textContent = result.reason;
    warning.classList.add('is-invalid');
    return;
  }
  const previousValue = currentPreviousValue(meter);
  const delta = previousValue != null && result.value != null
    ? result.value - previousValue
    : result.delta;
  if (deltaEl) {
    const info = deltaDisplayInfo(delta);
    deltaEl.className = info.className;
    deltaEl.textContent = info.text;
  }
  if (result.delta === 0) {
    warning.textContent = '';
    return;
  }
  if (result.warning) {
    card.classList.add('is-warning');
    warning.textContent = result.warning;
    warning.classList.add('is-warning');
  }
}

function updateCardValidation(id) {
  updateCardVisuals(id);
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
  if (!isViewingCurrentMonth()) return;
  const input = event.target.closest('[data-role="input"]');
  if (!input || input.readOnly) return;
  const card = input.closest('[data-meter-id]');
  if (!card) return;
  const digits = digitsOnly(input.value);
  if (input.value !== digits) input.value = digits;
  updateMeterDraft(card.dataset.meterId, digits);
}

function handlePrevInput(event) {
  if (!isViewingCurrentMonth()) return;
  const prevInput = event.target.closest('[data-role="prev"]');
  if (!prevInput) return;
  const card = prevInput.closest('[data-meter-id]');
  if (!card) return;
  const meter = getMeter(state, card.dataset.meterId);
  if (!meter) return;

  const digits = digitsOnly(prevInput.value);
  const previousBefore = meter.lastValue;
  meter.lastValue = digits ? Number(digits) : null;
  syncDraftWithPrevious(meter, previousBefore);

  saveStateSafe();
  refreshCurrentControl(card, meter);
  updateCardVisuals(meter.id);
}

function handleMeterChange(event) {
  const prevInput = event.target.closest('[data-role="prev"]');
  if (prevInput) {
    const card = prevInput.closest('[data-meter-id]');
    const meter = getMeter(state, card?.dataset.meterId);
    if (meter) {
      prevInput.value = meter.lastValue == null ? '' : formatReading(meter, meter.lastValue);
      updateCardVisuals(meter.id);
    }
    return;
  }

  const input = event.target.closest('[data-role="input"]');
  if (!input) return;
  const card = input.closest('[data-meter-id]');
  const meter = getMeter(state, card?.dataset.meterId);
  if (!meter) return;
  const digits = formatReading(meter, input.value);
  delete input.dataset.smartSelect;
  if (input.tagName !== 'BUTTON' && input.value !== digits) input.value = digits;
  if (meter.draft !== digits) {
    meter.draft = digits;
    meter.draftAt = digits ? new Date().toISOString() : null;
    saveStateSafe();
  }
  updateCardValidation(meter.id);
}

function handleReadingFocus(event) {
  if (!isViewingCurrentMonth()) return;
  const input = event.target.closest('[data-role="input"]');
  if (!input) return;
  const card = input.closest('[data-meter-id]');
  const meter = getMeter(state, card?.dataset.meterId);
  if (!meter || meter.group !== 'electricity' || input.readOnly) return;

  if (!input.value && meter.lastValue != null) {
    input.value = formatReading(meter, meter.lastValue);
    updateMeterDraft(meter.id, input.value);
  }
  const digits = digitsOnly(input.value);
  if (!digits) return;
  input.dataset.smartSelect = '1';
  const keep = Math.max(1, Math.min(4, digits.length - 1));
  const start = digits.length - keep;
  requestAnimationFrame(() => {
    try {
      input.setSelectionRange(start, digits.length);
    } catch {
      /* ignore */
    }
  });
}

function handleReadingClick(event) {
  if (!isViewingCurrentMonth()) return;
  const input = event.target.closest('[data-role="input"]');
  if (!input) return;
  const card = input.closest('[data-meter-id]');
  const meter = getMeter(state, card?.dataset.meterId);
  if (!meter || meter.group !== 'electricity' || input.readOnly) return;
  if (input.dataset.smartSelect !== '1') return;
  const digits = digitsOnly(input.value);
  if (!digits) return;
  const keep = Math.max(1, Math.min(4, digits.length - 1));
  const start = digits.length - keep;
  try {
    input.setSelectionRange(start, digits.length);
  } catch {
    /* ignore */
  }
  delete input.dataset.smartSelect;
}

function updateWaterWheelStyles() {
  if (!el.waterPickerWheel) return;
  const wheel = el.waterPickerWheel;
  const options = wheel.querySelectorAll('.picker-option');
  const activeIndex = waterWheelIndexFromScroll();
  const radius = WATER_WHEEL_ITEM_HEIGHT * 2.5;
  options.forEach((option, optionIndex) => {
    const offset = optionIndex * WATER_WHEEL_ITEM_HEIGHT - wheel.scrollTop;
    const t = Math.max(-1, Math.min(1, offset / radius));
    const absT = Math.abs(t);
    const scale = 1 - 0.22 * Math.pow(absT, 1.5);
    const angle = -t * 32;
    option.style.opacity = String(Math.max(0.16, 1 - 0.82 * Math.pow(absT, 0.9)));
    option.style.transform = `perspective(360px) rotateX(${angle.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
    const isActive = optionIndex === activeIndex;
    option.classList.toggle('is-active', isActive);
    option.setAttribute('aria-selected', isActive ? 'true' : 'false');
  });
}

function waterWheelIndexFromScroll() {
  if (!waterPickerState) return 0;
  const max = waterPickerState.values.length - 1;
  return Math.max(0, Math.min(max, Math.round(el.waterPickerWheel.scrollTop / WATER_WHEEL_ITEM_HEIGHT)));
}

function scrollWaterWheelTo(index, smooth = false) {
  if (!waterPickerState) return;
  const max = waterPickerState.values.length - 1;
  const target = Math.max(0, Math.min(max, index));
  waterPickerState.index = target;
  el.waterPickerWheel.scrollTo({
    top: target * WATER_WHEEL_ITEM_HEIGHT,
    behavior: smooth ? 'smooth' : 'auto',
  });
  if (!smooth) updateWaterWheelStyles();
}

function handleWaterWheelScroll() {
  if (!waterPickerState || waterWheelRaf) return;
  waterWheelRaf = requestAnimationFrame(() => {
    waterWheelRaf = null;
    if (!waterPickerState) return;
    waterPickerState.index = waterWheelIndexFromScroll();
    updateWaterWheelStyles();
  });
}

function openWaterPicker(meter) {
  if (!isViewingCurrentMonth()) return;
  if (!meter || meter.group !== 'water' || meter.lastValue == null) return;
  const { values } = waterOptionValues(meter);
  const selected = meter.draft ? formatReading(meter, meter.draft) : formatReading(meter, meter.lastValue);
  let index = values.indexOf(selected);
  if (index < 0) index = 0;
  waterPickerState = { meterId: meter.id, values, index };
  el.waterPickerTitle.textContent = meter.label;
  el.waterPickerModal.dataset.tone = meterToneClass(meter);
  el.waterPickerWheel.innerHTML = values
    .map((value, optionIndex) => `<div class="picker-option" role="option" data-index="${optionIndex}" aria-selected="false">${escapeHtml(value)}</div>`)
    .join('');
  openModal(el.waterPickerModal);
  requestAnimationFrame(() => {
    if (!waterPickerState) return;
    el.waterPickerWheel.scrollTop = index * WATER_WHEEL_ITEM_HEIGHT;
    updateWaterWheelStyles();
    try {
      el.waterPickerWheel.focus({ preventScroll: true });
    } catch {
      /* ignore */
    }
  });
}

function closeWaterPicker({ commit = false } = {}) {
  if (!waterPickerState) {
    el.waterPickerModal.hidden = true;
    updateBodyLock();
    return;
  }
  const picker = waterPickerState;
  if (commit) {
    const index = waterWheelIndexFromScroll();
    const value = picker.values[index];
    const meter = getMeter(state, picker.meterId);
    if (meter && value != null && meter.draft !== value) {
      meter.draft = formatReading(meter, value);
      meter.draftAt = new Date().toISOString();
      saveStateSafe();
      updateCardValidation(meter.id);
    }
  }
  if (waterWheelRaf) {
    cancelAnimationFrame(waterWheelRaf);
    waterWheelRaf = null;
  }
  waterPickerState = null;
  el.waterPickerModal.hidden = true;
  updateBodyLock();
}

function handleMeterClick(event) {
  if (!isViewingCurrentMonth()) return;
  const photoBtn = event.target.closest('[data-photo-meter]');
  if (photoBtn) {
    openPhotoScanner(photoBtn.dataset.photoMeter);
    return;
  }
  const sendBtn = event.target.closest('[data-send-type]');
  if (sendBtn) {
    openReview(sendBtn.dataset.sendType);
    return;
  }
  const trigger = event.target.closest('[data-picker="water"]');
  if (!trigger) return;
  const card = trigger.closest('[data-meter-id]');
  const meter = getMeter(state, card?.dataset.meterId);
  if (meter) openWaterPicker(meter);
}

function setPhotoMessage(text, type = 'info', spinner = false) {
  if (!text) {
    el.photoMessage.hidden = true;
    el.photoMessage.innerHTML = '';
    return;
  }
  el.photoMessage.hidden = false;
  el.photoMessage.className = `notice ${type} photo-status`;
  el.photoMessage.innerHTML = `${spinner ? '<span class="spinner"></span> ' : ''}${escapeHtml(text)}`;
}

function resetPhotoView() {
  el.photoStage.hidden = true;
  el.photoStage.style.width = '';
  el.photoStage.style.height = '';
  el.photoVideo.hidden = false;
  el.photoVideo.srcObject = null;
  el.photoVideo.pause();
  el.photoSnapshot.hidden = true;
  el.photoSnapshot.removeAttribute('src');
  el.photoGuide.hidden = false;
  el.photoResult.hidden = true;
  el.photoResult.innerHTML = '';
  el.photoActions.innerHTML = '';
  setPhotoMessage('');
}

function stopPhotoStream(ps) {
  if (!ps) return;
  if (ps.timer) {
    clearTimeout(ps.timer);
    ps.timer = null;
  }
  ps.stopped = true;
  if (ps.stream) {
    ps.stream.getTracks().forEach((track) => track.stop());
    ps.stream = null;
  }
  if (el.photoVideo) {
    el.photoVideo.pause();
    el.photoVideo.srcObject = null;
  }
}

function closePhotoModal() {
  if (photoState) stopPhotoStream(photoState);
  photoState = null;
  resetPhotoView();
  el.photoModal.hidden = true;
  updateBodyLock();
}

function openPhotoScanner(meterId) {
  const meter = getMeter(state, meterId);
  if (!meter) return;
  if (photoState) closePhotoModal();
  if (!navigator.mediaDevices?.getUserMedia) {
    photoState = { meterId: meter.id, status: 'error', stopped: true };
    openModal(el.photoModal);
    resetPhotoView();
    el.photoStage.hidden = true;
    setPhotoMessage('Камера недоступна в этом браузере. Введите показание вручную.', 'error');
    el.photoActions.innerHTML = '<button class="secondary-button" type="button" data-photo-action="manual">Ввести вручную</button>';
    return;
  }
  startPhotoScanner(meter);
}

function startPhotoScanner(meter) {
  if (photoState) closePhotoModal();
  const ps = {
    meterId: meter.id,
    status: 'starting',
    stream: null,
    timer: null,
    stopped: false,
    votes: new Map(),
    framesWithText: 0,
    frameAttempts: 0,
    consecutiveErrors: 0,
    result: null,
    lastMessage: '',
  };
  photoState = ps;
  openModal(el.photoModal);
  resetPhotoView();
  el.photoStage.hidden = false;
  el.photoGuide.hidden = false;
  el.photoVideo.hidden = false;
  el.photoSnapshot.hidden = true;
  setPhotoMessage('Запускаю камеру…', 'info', true);
  el.photoActions.innerHTML = '<button class="secondary-button" type="button" data-photo-action="manual">Ввести вручную</button>';
  connectPhotoCamera(ps);
}

function showPhotoScannerError(ps, message, canRetry = true) {
  if (photoState !== ps) return;
  stopPhotoStream(ps);
  ps.status = 'error';
  ps.error = message;
  el.photoStage.hidden = true;
  el.photoResult.hidden = true;
  el.photoResult.innerHTML = '';
  setPhotoMessage(message, 'error');
  el.photoActions.innerHTML = `${canRetry ? '<button class="primary-button" type="button" data-photo-action="retry">Попробовать снова</button>' : ''}<button class="secondary-button" type="button" data-photo-action="manual">Ввести вручную</button>`;
}

async function connectPhotoCamera(ps) {
  const meter = getMeter(state, ps.meterId);
  if (!meter) return;
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });
  } catch (error) {
    if (photoState !== ps || ps.stopped) return;
    const message = error?.name === 'NotAllowedError'
      ? 'Нет доступа к камере — разрешите доступ в настройках Safari.'
      : error?.name === 'NotFoundError'
        ? 'Камера не найдена.'
        : 'Не удалось запустить камеру.';
    showPhotoScannerError(ps, message, false);
    return;
  }
  if (photoState !== ps || ps.stopped) {
    stream.getTracks().forEach((track) => track.stop());
    return;
  }
  ps.stream = stream;
  el.photoVideo.srcObject = stream;
  el.photoGuide.hidden = false;
  fitCameraStage();
  el.photoVideo.play().catch(() => {});
  if (photoState !== ps || ps.stopped) return;
  fitCameraStage();
  setPhotoMessage('Загружаю локальный OCR…', 'info', true);
  try {
    await warmUpOcr((message) => {
      if (photoState !== ps) return;
      const text = describeProgress(message);
      if (text && text !== ps.lastMessage) {
        ps.lastMessage = text;
        setPhotoMessage(text, 'info', true);
      }
    });
  } catch (error) {
    if (photoState !== ps || ps.stopped) return;
    const message = error?.message === 'OCR_TIMEOUT'
      ? 'Локальный OCR не запустился за 30 секунд. Нажмите «Попробовать снова».'
      : 'Не удалось запустить локальный OCR. Нажмите «Попробовать снова».';
    showPhotoScannerError(ps, message, true);
    return;
  }
  if (photoState !== ps || ps.stopped || ps.status !== 'starting') return;
  ps.status = 'scanning';
  setPhotoMessage('Наведите камеру на табло счётчика', 'info', true);
  el.photoActions.innerHTML = '<button class="secondary-button" type="button" data-photo-action="stop">Остановить</button><button class="secondary-button" type="button" data-photo-action="manual">Ввести вручную</button>';
  schedulePhotoFrame(ps);
}

function fitCameraStage() {
  const video = el.photoVideo;
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height || el.photoStage.hidden) return;
  const style = getComputedStyle(el.photoContent);
  const paddingLeft = parseFloat(style.paddingLeft) || 0;
  const paddingRight = parseFloat(style.paddingRight) || 0;
  const maxWidth = Math.max(160, el.photoContent.clientWidth - paddingLeft - paddingRight);
  const maxHeight = Math.max(160, Math.min(window.innerHeight * 0.46, 420));
  const scale = Math.min(maxWidth / width, maxHeight / height);
  el.photoStage.style.width = `${Math.max(1, Math.round(width * scale))}px`;
  el.photoStage.style.height = `${Math.max(1, Math.round(height * scale))}px`;
}

function capturePhotoCrop() {
  const video = el.photoVideo;
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) return null;
  const sx = width * 0.08;
  const sy = height * 0.32;
  const sw = width * 0.84;
  const sh = height * 0.36;
  const targetWidth = Math.max(640, Math.min(900, Math.round(sw * 1.2)));
  const scale = targetWidth / sw;
  const canvas = el.photoCanvas;
  canvas.width = Math.max(1, Math.round(sw * scale));
  canvas.height = Math.max(1, Math.round(sh * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function capturePhotoSnapshot() {
  const video = el.photoVideo;
  if (!video.videoWidth) return;
  const scale = Math.min(1, 600 / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  const context = canvas.getContext('2d');
  if (!context) return;
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  el.photoSnapshot.src = canvas.toDataURL('image/jpeg', 0.8);
  el.photoSnapshot.hidden = false;
  el.photoVideo.hidden = true;
  el.photoGuide.hidden = true;
}

function schedulePhotoFrame(ps) {
  if (photoState !== ps || ps.stopped || ps.status !== 'scanning') return;
  ps.timer = setTimeout(() => {
    scanPhotoFrame(ps);
  }, 120);
}

async function scanPhotoFrame(ps) {
  ps.timer = null;
  if (photoState !== ps || ps.stopped || ps.status !== 'scanning') return;
  const meter = getMeter(state, ps.meterId);
  if (!meter) return;
  const video = el.photoVideo;
  if (!video || video.readyState < 2 || !video.videoWidth) {
    schedulePhotoFrame(ps);
    return;
  }
  ps.frameAttempts += 1;
  const crop = capturePhotoCrop();
  if (!crop) {
    schedulePhotoFrame(ps);
    return;
  }
  try {
    const gray = makeOcrVariant(crop, 'gray');
    let result = await recognizeOcrCanvas(gray, meter);
    if (photoState !== ps || ps.stopped) return;
    if (!result.candidates.length) {
      const threshold = makeOcrVariant(crop, 'threshold');
      result = await recognizeOcrCanvas(threshold, meter);
      if (photoState !== ps || ps.stopped) return;
    }
    ps.consecutiveErrors = 0;
    processPhotoFrameResult(ps, meter, result);
  } catch (error) {
    if (photoState !== ps || ps.stopped) return;
    console.warn('OCR frame failed', error);
    ps.consecutiveErrors += 1;
    if (ps.consecutiveErrors >= 3) {
      showPhotoScannerError(ps, 'Не удалось распознать кадр. Попробуйте ещё раз или введите вручную.', true);
      return;
    }
  }
  if (photoState === ps && ps.status === 'scanning') schedulePhotoFrame(ps);
}

function buildPhotoResult(sorted, total, manualStop = false) {
  const best = sorted[0];
  const topCount = best.topCount || 0;
  const avgConf = topCount ? best.topConfSum / topCount : 0;
  const agreement = total ? topCount / total : 0;
  let confidence = Math.max(0, Math.min(0.99, avgConf * (0.45 + 0.55 * agreement)));
  if (manualStop && topCount < 3) confidence *= 0.8;
  const alternatives = sorted.slice(1, 4).map((item) => {
    const itemAgreement = total ? item.count / total : 0;
    const itemConf = Math.min(0.99, (item.confSum / item.count) * (0.45 + 0.55 * itemAgreement));
    return { reading: item.value, confidence: itemConf };
  });
  return {
    reading: best.value,
    confidence,
    alternatives,
    note: `Совпадений: ${topCount} из ${total}`,
  };
}

function renderPhotoResult(result, meter) {
  const confidence = Math.round(result.confidence * 100);
  const lowClass = result.confidence < 0.6 ? ' is-low' : '';
  const alternatives = result.alternatives?.length
    ? `<div class="photo-alts"><span>Другие варианты:</span>${result.alternatives
        .map((alt, index) => `<button class="photo-alt-btn" type="button" data-photo-alt="${index}">${escapeHtml(alt.reading)} <small>${Math.round(alt.confidence * 100)}%</small></button>`)
        .join('')}</div>`
    : '';
  el.photoResult.hidden = false;
  el.photoResult.innerHTML = `
    <div class="photo-meter-label">${escapeHtml(meterRowTitle(meter))}${meterRowTitle(meter) !== meter.label ? ` · ${escapeHtml(meter.label)}` : ''}</div>
    <div class="photo-reading">${escapeHtml(result.reading)}</div>
    <div class="photo-confidence${lowClass}">Уверенность: ${confidence}%</div>
    ${result.note ? `<p class="hint photo-note">${escapeHtml(result.note)}</p>` : ''}
    ${alternatives}
  `;
}

function sortedPhotoVotes(ps) {
  return [...ps.votes.values()].sort((a, b) => {
    if (b.topCount !== a.topCount) return b.topCount - a.topCount;
    if (b.count !== a.count) return b.count - a.count;
    const confDiff = (b.confSum / b.count) - (a.confSum / a.count);
    if (confDiff !== 0) return confDiff;
    const scoreDiff = (b.scoreSum / b.count) - (a.scoreSum / a.count);
    if (scoreDiff !== 0) return scoreDiff;
    return Number(a.value) - Number(b.value);
  });
}

function processPhotoFrameResult(ps, meter, result) {
  if (photoState !== ps || ps.status !== 'scanning') return;
  const candidates = result.candidates || [];
  if (!candidates.length) {
    if (ps.lastMessage !== 'Ищу цифры… Держите табло в рамке') {
      ps.lastMessage = 'Ищу цифры… Держите табло в рамке';
      setPhotoMessage(ps.lastMessage, 'info', true);
    }
    return;
  }
  const confidence = Math.max(0, Math.min(1, (Number(result.confidence) || 0) / 100));
  candidates.slice(0, 3).forEach((candidate, index) => {
    const weight = index === 0 ? 1 : index === 1 ? 0.45 : 0.25;
    const value = candidate.value;
    const entry = ps.votes.get(value) || { value, count: 0, topCount: 0, confSum: 0, topConfSum: 0, scoreSum: 0 };
    entry.count += weight;
    entry.confSum += confidence * weight;
    entry.scoreSum += (Number(candidate.score) || 0) * weight;
    if (index === 0) {
      entry.topCount += 1;
      entry.topConfSum += confidence;
    }
    ps.votes.set(value, entry);
  });
  ps.framesWithText += 1;
  const sorted = sortedPhotoVotes(ps);
  const best = sorted[0];
  const agreement = best.topCount / ps.framesWithText;
  if (best.topCount >= 3 && agreement >= 0.6) {
    finishPhotoScan(ps, meter, sorted, ps.framesWithText);
    return;
  }
  const message = `Читаю: ${best.value}${best.topCount > 1 ? ` · совпадений ${best.topCount}/${ps.framesWithText}` : ''}`;
  if (message !== ps.lastMessage) {
    ps.lastMessage = message;
    setPhotoMessage(message, 'info', true);
  }
}

function finishPhotoScan(ps, meter, sorted, total, { manualStop = false } = {}) {
  if (photoState !== ps) return;
  ps.status = 'result';
  capturePhotoSnapshot();
  stopPhotoStream(ps);
  const result = buildPhotoResult(sorted, total, manualStop);
  ps.result = result;
  setPhotoMessage('');
  renderPhotoResult(result, meter);
  el.photoActions.innerHTML = '<button class="primary-button" type="button" data-photo-action="apply">Применить</button><button class="secondary-button" type="button" data-photo-action="continue">Продолжить сканирование</button><button class="secondary-button" type="button" data-photo-action="manual">Ввести вручную</button>';
}

function handlePhotoModalClick(event) {
  if (!photoState) return;
  const altBtn = event.target.closest('[data-photo-alt]');
  if (altBtn && photoState.status === 'result') {
    const index = Number(altBtn.dataset.photoAlt);
    const alt = photoState.result?.alternatives?.[index];
    if (alt) {
      const previous = {
        reading: photoState.result.reading,
        confidence: photoState.result.confidence,
      };
      photoState.result.reading = alt.reading;
      photoState.result.confidence = alt.confidence;
      photoState.result.alternatives[index] = previous;
      const meter = getMeter(state, photoState.meterId);
      if (meter) renderPhotoResult(photoState.result, meter);
    }
    return;
  }
  const button = event.target.closest('[data-photo-action]');
  if (!button) return;
  const action = button.dataset.photoAction;
  if (action === 'apply') {
    const meter = getMeter(state, photoState.meterId);
    const reading = photoState.result?.reading;
    if (meter && reading) {
      const digits = formatReading(meter, reading);
      closePhotoModal();
      updateMeterDraft(meter.id, digits);
      showToast(`Показание применено: ${digits}`);
    }
  } else if (action === 'manual') {
    const meterId = photoState.meterId;
    closePhotoModal();
    const card = meterCard(meterId);
    const input = card?.querySelector('[data-role="input"]');
    if (!input) return;
    if (input.dataset.picker === 'water') input.click();
    else input.focus();
  } else if (action === 'stop') {
    const meter = getMeter(state, photoState.meterId);
    const sorted = sortedPhotoVotes(photoState);
    if (meter && sorted.length) {
      finishPhotoScan(photoState, meter, sorted, photoState.framesWithText, { manualStop: true });
    } else {
      showPhotoScannerError(photoState, 'Пока не удалось прочитать цифры — наведите ровнее или введите вручную.', true);
    }
  } else if (action === 'continue' || action === 'retry') {
    const meter = getMeter(state, photoState.meterId);
    if (meter) startPhotoScanner(meter);
  }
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
  const items = state.submissions.map((submission) => {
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

function openReview(target = 'all') {
  if (!isViewingCurrentMonth() || !el.reviewModal.hidden) return;
  const derived = deriveReview();
  if (target === 'water') {
    if (!derived.waterValuesReady) {
      showToast('Вода не готова к отправке — проверьте показания', 'error');
      return;
    }
  } else if (target === 'electricity') {
    if (!derived.electricReady) {
      showToast('Электроэнергия не готова к отправке — проверьте показания', 'error');
      return;
    }
  } else if (!derived.waterValuesReady && !derived.electricReady) {
    showToast('Сначала заполните хотя бы воду или электроэнергию', 'error');
    return;
  }
  const scope = target === 'water' || target === 'electricity' ? target : 'all';
  reviewState = {
    target: scope,
    peAccount: String(state.settings.peAccount || '').trim(),
    peForm: null,
    peError: '',
    peErrorCode: '',
    peLoading: false,
    peResult: null,
    waterEmailOpened: false,
    waterConfirmed: null,
  };
  el.reviewTitle.textContent = scope === 'water'
    ? 'Отправка воды'
    : scope === 'electricity' ? 'Электроэнергия' : 'Проверка';
  openModal(el.reviewModal);
  renderReview();
  if (scope !== 'water' && reviewState.peAccount && derived.electricReady) {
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
    } else if (reviewState.peResult.code === 'HTTP_403') {
      html += `<div class="notice error">${escapeHtml(reviewState.peResult.message)}</div>`;
      html += `<div class="review-actions">${DEMO ? '' : '<button class="primary-button" type="button" data-action="open-pe">Открыть форму на сайте</button>'}<button class="secondary-button" type="button" data-action="copy-pe">Скопировать значения</button></div>`;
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
    if (reviewState.peErrorCode === 'HTTP_403') {
      html += `<div class="review-actions">${DEMO ? '' : '<button class="primary-button" type="button" data-action="open-pe">Открыть форму на сайте</button>'}<button class="secondary-button" type="button" data-action="copy-pe">Скопировать значения</button></div>`;
    } else {
      html += `<div class="review-actions"><button class="secondary-button" type="button" data-action="reload-pe">Повторить проверку</button>${DEMO ? '' : '<button class="secondary-button" type="button" data-action="open-pe">Открыть форму на сайте</button>'}</div>`;
    }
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
  const target = reviewState.target || 'all';
  const hasWater = derived.waterMeters.length > 0 && (target === 'all' || target === 'water');
  const hasElectric = derived.electricMeters.length > 0 && (target === 'all' || target === 'electricity');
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
    meter.draft = formatReading(meter, meter.lastValue);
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
  const proxyUrl = state.settings.peProxyUrl || '';
  const rs = reviewState;
  rs.peLoading = true;
  rs.peLoadingLabel = 'Проверяю счёт…';
  rs.peError = '';
  rs.peErrorCode = '';
  rs.peResult = null;
  renderReview();
  try {
    const form = await peLookupFn(account, { proxyUrl });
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
      if (row) {
        const previousBefore = meter.lastValue;
        meter.lastValue = row.previousValue;
        syncDraftWithPrevious(meter, previousBefore);
      }
    }
    saveStateSafe();
    renderMeters();
    renderReview();
  } catch (error) {
    if (reviewState !== rs) return;
    rs.peLoading = false;
    rs.peError = error.message || 'Не удалось получить форму';
    rs.peErrorCode = error.code || '';
    renderReview();
  }
}

function applyPeSuccess(readings, status = 'verified') {
  const values = {};
  for (const [tariff, value] of Object.entries(readings)) {
    const meter = state.meters.find((item) => item.group === 'electricity' && item.tariff === tariff);
    if (!meter) continue;
    meter.lastValue = Number(value);
    meter.draft = formatReading(meter, meter.lastValue);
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
  const proxyUrl = state.settings.peProxyUrl || '';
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
      proxyUrl,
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
    const toastMessage = error.code === 'HTTP_403'
      ? 'Сайт заблокировал автоотправку (403) — используйте форму на сайте'
      : (error.message || 'Ошибка отправки в Пермэнергосбыт');
    showToast(toastMessage, 'error', 6000);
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
    const result = await peVerifyFn(rs.peAccount, readings, { attempts: 4, initialDelayMs: 500, delayMs: 3000, proxyUrl: state.settings.peProxyUrl || '' });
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
  const account = reviewState?.peAccount || state.settings.peAccount || '';
  window.open(peFormUrl(account), '_blank', 'noopener');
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

function fillSettingsForm() {
  el.setApartment.value = state.settings.apartment || '';
  el.setName.value = state.settings.name || '';
  el.setTszhEmail.value = state.settings.tszhEmail || '';
  el.setEmailSubject.value = state.settings.emailSubject || '';
  el.setEmailHeader.value = state.settings.emailHeader || '';
  el.setEmailFooter.value = state.settings.emailFooter || '';
  el.setPeAccount.value = state.settings.peAccount || '';
  el.setPeProxyUrl.value = state.settings.peProxyUrl || '';
  el.settingsVersion.textContent = `Версия ${APP_VERSION} · данные только на этом устройстве`;
  renderMeterSettings();
  renderPeLookupResult();
}

function setActiveTab(tab) {
  const next = ['readings', 'history', 'settings'].includes(tab) ? tab : 'readings';
  activeTab = next;
  document.body.dataset.tab = next;
  el.readingsView.hidden = next !== 'readings';
  el.historyView.hidden = next !== 'history';
  el.settingsView.hidden = next !== 'settings';
  el.settingsBar.hidden = next !== 'settings';
  el.tabBar.querySelectorAll('.tab-item[data-tab]').forEach((item) => {
    const active = item.dataset.tab === next;
    item.classList.toggle('is-active', active);
    if (active) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  });
  if (next === 'settings') fillSettingsForm();
  if (next === 'history') renderHistory();
  renderHeader();
  window.scrollTo(0, 0);
}

function openSettings() {
  closeReview();
  setActiveTab('settings');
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
        <div class="meter-order">
          <button type="button" class="secondary-button meter-move-btn" data-action="move-up">↑ Выше</button>
          <button type="button" class="secondary-button meter-move-btn" data-action="move-down">↓ Ниже</button>
        </div>
      </details>
    `;
  }).join('');
  updateMeterOrderButtons();
}

function updateMeterOrderButtons() {
  const details = [...el.meterSettings.querySelectorAll('details[data-meter-id]')];
  for (const detail of details) {
    const meter = getMeter(state, detail.dataset.meterId);
    if (!meter) continue;
    const siblings = details.filter((item) => getMeter(state, item.dataset.meterId)?.group === meter.group);
    const index = siblings.indexOf(detail);
    const up = detail.querySelector('[data-action="move-up"]');
    const down = detail.querySelector('[data-action="move-down"]');
    if (up) up.disabled = index <= 0;
    if (down) down.disabled = index >= siblings.length - 1;
  }
}

function handleMeterOrderClick(event) {
  const button = event.target.closest('[data-action="move-up"], [data-action="move-down"]');
  if (!button) return;
  event.preventDefault();
  const details = button.closest('details[data-meter-id]');
  if (!details) return;
  const meter = getMeter(state, details.dataset.meterId);
  if (!meter) return;
  const all = [...el.meterSettings.querySelectorAll('details[data-meter-id]')];
  const siblings = all.filter((item) => getMeter(state, item.dataset.meterId)?.group === meter.group);
  const index = siblings.indexOf(details);
  if (button.dataset.action === 'move-up' && index > 0) {
    siblings[index - 1].before(details);
  } else if (button.dataset.action === 'move-down' && index < siblings.length - 1) {
    siblings[index + 1].after(details);
  }
  updateMeterOrderButtons();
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
    peProxyUrl: normalizeProxyUrl(el.setPeProxyUrl.value),
  };

  if (settings.tszhEmail && !isValidEmail(settings.tszhEmail)) {
    throw new Error('Email ТСЖ выглядит некорректно');
  }
  if (settings.peAccount && !/^\d{10,11}$/.test(settings.peAccount)) {
    throw new Error('Лицевой счёт должен состоять из 10–11 цифр');
  }
  if (el.setPeProxyUrl.value.trim() && !settings.peProxyUrl) {
    throw new Error('URL прокси должен начинаться с https:// или http://');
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
    const previousBefore = meter.lastValue;
    meter.label = label;
    meter.digits = Math.round(digits);
    meter.maxMonthly = maxMonthly;
    meter.enabled = field('enabled').checked;
    meter.lastValue = lastRaw ? Number(lastRaw) : null;
    syncDraftWithPrevious(meter, previousBefore);
    const normalizedDraft = formatReading(meter, meter.draft);
    if (normalizedDraft.length > meter.digits) {
      meter.draft = normalizedDraft.slice(0, meter.digits);
    }
  }

  const ordered = [...el.meterSettings.querySelectorAll('details[data-meter-id]')]
    .map((details) => meters.find((meter) => meter.id === details.dataset.meterId))
    .filter(Boolean);
  const missing = meters.filter((meter) => !ordered.includes(meter));
  return { settings, meters: [...ordered, ...missing] };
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
    viewMonthDate = currentMonthStart();
    setActiveTab('readings');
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
  const proxyRaw = el.setPeProxyUrl.value.trim();
  const proxyUrl = normalizeProxyUrl(proxyRaw);
  if (proxyRaw && !proxyUrl) {
    showToast('URL прокси должен начинаться с https:// или http://', 'error');
    return;
  }
  el.peLookupBtn.disabled = true;
  el.peLookupBtn.textContent = 'Проверяю…';
  el.peLookupResult.hidden = false;
  el.peLookupResult.className = 'lookup-result';
  el.peLookupResult.innerHTML = '<span class="spinner"></span> Запрашиваю форму на сайте…';
  try {
    const form = await peLookupFn(account, { proxyUrl });
    state.settings.peAccount = account;
    state.settings.peAddress = form.address;
    state.settings.peMeterType = form.meterType;
    state.settings.peMeterNumber = form.meterNumber;
    state.settings.peTariffs = form.tariffs;
    state.settings.peCheckedAt = new Date().toISOString();
    for (const meter of state.meters.filter((item) => item.group === 'electricity' && item.tariff)) {
      const row = form.tariffs.find((item) => item.tariff === meter.tariff);
      if (row) {
        const previousBefore = meter.lastValue;
        meter.lastValue = row.previousValue;
        syncDraftWithPrevious(meter, previousBefore);
        const input = el.meterSettings.querySelector(`details[data-meter-id="${meter.id}"] [data-field="lastValue"]`);
        if (input) input.value = String(row.previousValue);
      }
    }
    saveStateSafe();
    renderPeLookupResult(form);
    renderMeters();
    showToast('Счёт найден. Проверка ничего не отправила.');
  } catch (error) {
    el.peLookupResult.hidden = false;
    el.peLookupResult.className = 'lookup-result is-error';
    el.peLookupResult.textContent = error.message || 'Не удалось проверить счёт';
    const toastMessage = error.code === 'HTTP_403'
      ? 'Сайт блокирует автопроверку (403) — откройте форму вручную'
      : (error.message || 'Не удалось проверить счёт');
    showToast(toastMessage, 'error', 6000);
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

function handleReviewClick(event) {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  if (action === 'send-water') sendWaterEmail();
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

function handleMeterInput(event) {
  if (event.target.closest('[data-role="prev"]')) {
    handlePrevInput(event);
    return;
  }
  handleDraftInput(event);
}

function bindEvents() {
  const isEditable = (target) => target instanceof Element && Boolean(target.closest('input, textarea, select'));

  document.addEventListener('selectstart', (event) => {
    if (isEditable(event.target)) return;
    event.preventDefault();
  });
  document.addEventListener('copy', (event) => {
    if (isEditable(event.target)) return;
    event.preventDefault();
  });
  document.addEventListener('contextmenu', (event) => {
    if (isEditable(event.target)) return;
    event.preventDefault();
  });
  document.addEventListener('gesturestart', (event) => event.preventDefault());
  document.addEventListener('dblclick', (event) => {
    if (isEditable(event.target)) return;
    event.preventDefault();
  });

  el.tabBar.addEventListener('click', (event) => {
    const tab = event.target.closest('.tab-item[data-tab]');
    if (tab) setActiveTab(tab.dataset.tab);
  });
  el.prevMonthBtn.addEventListener('click', () => shiftViewMonth(-1));
  el.nextMonthBtn.addEventListener('click', () => shiftViewMonth(1));

  for (const container of [el.waterMeters, el.electricMeters]) {
    container.addEventListener('input', handleMeterInput);
    container.addEventListener('change', handleMeterChange);
    container.addEventListener('focusout', handleMeterChange);
    container.addEventListener('focusin', handleReadingFocus);
    container.addEventListener('click', handleReadingClick);
    container.addEventListener('click', handleMeterClick);
  }

  el.waterPickerCancel.addEventListener('click', () => closeWaterPicker());
  el.waterPickerDone.addEventListener('click', () => closeWaterPicker({ commit: true }));
  el.waterPickerWheel.addEventListener('scroll', handleWaterWheelScroll, { passive: true });
  el.waterPickerWheel.addEventListener('click', (event) => {
    const option = event.target.closest('.picker-option');
    if (!option || !waterPickerState) return;
    scrollWaterWheelTo(Number(option.dataset.index), true);
  });
  el.waterPickerWheel.addEventListener('keydown', (event) => {
    if (!waterPickerState) return;
    const max = waterPickerState.values.length - 1;
    let index = waterPickerState.index;
    if (event.key === 'ArrowUp') index -= 1;
    else if (event.key === 'ArrowDown') index += 1;
    else if (event.key === 'Home') index = 0;
    else if (event.key === 'End') index = max;
    else return;
    event.preventDefault();
    scrollWaterWheelTo(Math.max(0, Math.min(max, index)), true);
  });

  el.reviewContent.addEventListener('click', handleReviewClick);
  el.photoContent.addEventListener('click', handlePhotoModalClick);
  el.photoVideo.addEventListener('loadedmetadata', fitCameraStage);
  window.addEventListener('resize', () => {
    if (!el.photoModal.hidden) fitCameraStage();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden || !photoState) return;
    if (photoState.status === 'starting' || photoState.status === 'scanning') {
      showPhotoScannerError(photoState, 'Камера остановлена. Нажмите «Попробовать снова».', true);
    }
  });

  document.querySelectorAll('[data-close]').forEach((node) => {
    node.addEventListener('click', () => {
      if (node.dataset.close === 'photo') closePhotoModal();
      if (node.dataset.close === 'water-picker') closeWaterPicker();
      if (node.dataset.close === 'review') closeReview();
    });
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (!el.photoModal.hidden) {
      closePhotoModal();
    } else if (!el.waterPickerModal.hidden) {
      closeWaterPicker();
    } else if (!el.reviewModal.hidden) {
      closeReview();
    }
  });

  el.settingsForm.addEventListener('submit', handleSettingsSubmit);
  el.meterSettings.addEventListener('click', handleMeterOrderClick);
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
  window.__COUNTER_BUILD = APP_VERSION;
  cacheElements();
  if (el.appVersion) el.appVersion.textContent = APP_VERSION;
  viewMonthDate = currentMonthStart();
  if (DEMO) el.demoBanner.hidden = false;
  prefillDrafts();
  renderAll();
  bindEvents();
  setActiveTab('readings');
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
