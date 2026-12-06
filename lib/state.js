/* Состояние приложения и чистые помощники.
 * Всё хранится в localStorage — сервера нет.
 */

export const APP_VERSION = 1;
export const STORAGE_KEY = 'counter.state.v1';

const DEFAULT_METERS = [
  {
    id: 'water_cold_1',
    label: 'ХВС кухня',
    group: 'water',
    digits: 5,
    maxMonthly: 20,
    enabled: true,
    tariff: null,
  },
  {
    id: 'water_hot_1',
    label: 'ГВС кухня',
    group: 'water',
    digits: 5,
    maxMonthly: 20,
    enabled: true,
    tariff: null,
  },
  {
    id: 'water_cold_2',
    label: 'ХВС ванная',
    group: 'water',
    digits: 5,
    maxMonthly: 20,
    enabled: true,
    tariff: null,
  },
  {
    id: 'water_hot_2',
    label: 'ГВС ванная',
    group: 'water',
    digits: 5,
    maxMonthly: 20,
    enabled: true,
    tariff: null,
  },
  {
    id: 'electric_day',
    label: 'ЭЭ день (T1)',
    group: 'electricity',
    digits: 5,
    maxMonthly: 2000,
    enabled: true,
    tariff: 'T1',
  },
  {
    id: 'electric_night',
    label: 'ЭЭ ночь (T2)',
    group: 'electricity',
    digits: 5,
    maxMonthly: 2000,
    enabled: true,
    tariff: 'T2',
  },
];

export function createDefaultState() {
  return {
    version: APP_VERSION,
    createdAt: new Date().toISOString(),
    meters: DEFAULT_METERS.map((meter) => ({
      ...meter,
      lastValue: null,
      draft: '',
      draftAt: null,
    })),
    settings: {
      apartment: '',
      name: '',
      tszhEmail: '',
      emailSubject: 'Показания ИПУ, кв. {apartment}, {month}',
      emailHeader: 'Добрый день! Показания за {month}:',
      emailFooter: 'С уважением, {name}',
      peAccount: '',
      peAddress: '',
      peMeterType: '',
      peMeterNumber: '',
      peTariffs: [],
      peCheckedAt: null,
      deadlineDay: 25,
    },
    submissions: [],
  };
}

const LEGACY_LABELS = {
  water_cold_1: 'ХВС 1',
  water_hot_1: 'ГВС 1',
  water_cold_2: 'ХВС 2',
  water_hot_2: 'ГВС 2',
};

function mergeMeter(base, saved) {
  if (!saved || typeof saved !== 'object') return { ...base };
  const meter = { ...base };
  for (const key of ['label', 'group', 'tariff']) {
    if (typeof saved[key] === 'string') meter[key] = saved[key];
  }
  if (meter.label === LEGACY_LABELS[meter.id]) meter.label = base.label;
  for (const key of ['digits', 'maxMonthly', 'lastValue']) {
    if (saved[key] === null) {
      meter[key] = null;
    } else if (Number.isFinite(Number(saved[key]))) {
      meter[key] = Number(saved[key]);
    }
  }
  meter.enabled = saved.enabled !== false;
  meter.draft = typeof saved.draft === 'string' ? saved.draft.replace(/\D/g, '') : '';
  meter.draftAt = typeof saved.draftAt === 'string' ? saved.draftAt : null;
  return meter;
}

export function mergeState(base, saved) {
  if (!saved || typeof saved !== 'object') return base;
  const state = { ...base };
  state.version = APP_VERSION;
  state.createdAt = typeof saved.createdAt === 'string' ? saved.createdAt : base.createdAt;
  state.settings = { ...base.settings, ...(saved.settings && typeof saved.settings === 'object' ? saved.settings : {}) };
  state.settings.deadlineDay = Number(state.settings.deadlineDay) || 25;
  state.settings.peTariffs = Array.isArray(state.settings.peTariffs) ? state.settings.peTariffs : [];
  state.meters = base.meters.map((meter) => mergeMeter(meter, (Array.isArray(saved.meters) ? saved.meters : []).find((m) => m && m.id === meter.id)));
  state.submissions = Array.isArray(saved.submissions) ? saved.submissions.filter((s) => s && typeof s === 'object').slice(0, 50) : [];
  return state;
}

export function loadState(key = STORAGE_KEY) {
  const base = createDefaultState();
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return base;
    return mergeState(base, JSON.parse(raw));
  } catch (error) {
    console.warn('Не удалось прочитать сохранённые данные', error);
    return base;
  }
}

export function saveState(state, key = STORAGE_KEY) {
  localStorage.setItem(key, JSON.stringify(state));
}

export function resetState(key = STORAGE_KEY) {
  localStorage.removeItem(key);
}

export function getMeter(state, id) {
  return state.meters.find((meter) => meter.id === id) || null;
}

export function enabledMeters(state, group = null) {
  return state.meters.filter((meter) => meter.enabled && (!group || meter.group === group));
}

export function digitsOnly(value) {
  return String(value ?? '').replace(/\D/g, '');
}

export function formatReading(meter, raw) {
  const digits = digitsOnly(raw);
  if (!digits) return '';
  if (meter.digits && digits.length < meter.digits) return digits.padStart(meter.digits, '0');
  return digits;
}

export function formatPeValue(value) {
  return Number(value).toFixed(3);
}

/**
 * Проверяет введённое показание.
 * @returns {{ok: boolean, value: number|null, digits: string, delta: number|null, reason: string, warning: string}}
 */
export function validateReading(meter, raw) {
  const digits = digitsOnly(raw);
  const empty = { ok: false, value: null, digits, delta: null, reason: 'Введите показание', warning: '' };
  if (!digits) return empty;
  if (digits.length > 9) {
    return { ...empty, reason: 'Слишком много цифр — проверьте' };
  }
  const value = Number(digits);
  if (!Number.isFinite(value)) {
    return { ...empty, reason: 'Не число' };
  }
  if (meter.digits && digits.length > meter.digits) {
    return { ...empty, value, reason: `Больше ${meter.digits} цифр — проверьте` };
  }
  let warning = '';
  if (meter.digits && digits.length < meter.digits) {
    warning = `Похоже, не хватает ведущих нулей (${meter.digits} цифр)`;
  }
  let delta = null;
  if (meter.lastValue != null) {
    delta = value - meter.lastValue;
    if (delta < 0) {
      return { ...empty, value, delta, reason: 'Меньше предыдущего значения' };
    }
    if (delta > (meter.maxMonthly || Infinity)) {
      return { ...empty, value, delta, reason: `Расход ${delta} больше лимита ${meter.maxMonthly}` };
    }
    if (delta === 0) {
      warning = warning ? `${warning}; значение не изменилось` : 'Значение не изменилось';
    }
  }
  return { ok: true, value, digits, delta, reason: '', warning };
}

export function uid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function addSubmission(state, submission) {
  state.submissions.unshift({
    id: uid(),
    at: new Date().toISOString(),
    ...submission,
  });
  state.submissions = state.submissions.slice(0, 50);
}

export function currentMonthKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function isSameMonth(iso, date = new Date()) {
  if (!iso) return false;
  const value = new Date(iso);
  return value.getFullYear() === date.getFullYear() && value.getMonth() === date.getMonth();
}

export function capitalize(text) {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

export function monthLabel(date = new Date()) {
  return new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' })
    .format(date)
    .replace(' г.', '');
}

export function monthLabelCap(date = new Date()) {
  return capitalize(monthLabel(date));
}

export function formatDate(date = new Date()) {
  return new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
}

export function formatDateTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function deadlineInfo(state, now = new Date()) {
  const day = Math.min(Math.max(Number(state.settings.deadlineDay) || 25, 1), 28);
  const deadline = new Date(now.getFullYear(), now.getMonth(), day, 23, 59, 59);
  const passed = now > deadline;
  const label = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' }).format(deadline);
  return { date: deadline, passed, label, day };
}

export function submissionsForMonth(state, monthKey = currentMonthKey()) {
  return state.submissions.filter((submission) => {
    const date = new Date(submission.at);
    if (Number.isNaN(date.getTime())) return false;
    return currentMonthKey(date) === monthKey;
  });
}
