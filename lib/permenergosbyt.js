/* Клиент публичной формы передачи показаний Пермэнергосбыта.
 *
 * Это не официальный API. Используется тот же публичный endpoint, что и
 * форма https://lk.permenergosbyt.ru/personal/measure_without_auth:
 *   action=measure_form  -> форма с адресом, тарифами и предыдущими значениями
 *   action=save_measure  -> отправка
 *
 * Успех нельзя определять по ответу: сайт отвечает «Показания приняты»
 * даже на заведомо пустой запрос. Поэтому после отправки мы заново читаем
 * форму и сравниваем prev-значения с отправленными.
 */

export const PE_API_URL = 'https://lk.permenergosbyt.ru/bb/ShowProc2/web.lk_redirect_measure_without_auth';
export const PE_FORM_URL = 'https://lk.permenergosbyt.ru/personal/measure_without_auth';

export function peFormUrl(account) {
  const value = String(account || '').trim();
  if (!/^\d{10,11}$/.test(value)) return PE_FORM_URL;
  return `${PE_FORM_URL}?account=${encodeURIComponent(value)}`;
}

export function normalizeProxyUrl(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    return url.toString().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

function resolveApiEndpoint(proxyUrl) {
  const raw = String(proxyUrl ?? '').trim();
  if (!raw) return PE_API_URL;
  const normalized = normalizeProxyUrl(raw);
  if (!normalized) {
    throw new PermEnergosbytError('Некорректный URL прокси (нужен https://...)', 'BAD_PROXY');
  }
  return normalized;
}

function httpError(response, body = '') {
  if (response.status === 403) {
    if (/Origin not allowed/i.test(body)) {
      return new PermEnergosbytError(
        'Прокси отклонил запрос: Origin приложения не разрешён в коде Worker. Обновите код Worker в Cloudflare.',
        'PROXY_ORIGIN'
      );
    }
    return new PermEnergosbytError(
      'Сайт Пермэнергосбыта отклонил автоматический запрос (HTTP 403): защита сайта блокирует сторонние приложения. Укажите URL прокси в настройках или нажмите «Открыть форму на сайте» — лицевой счёт подставится, а значения можно вставить из буфера.',
      'HTTP_403'
    );
  }
  const detail = String(body || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (response.status === 502 || response.status === 503 || response.status === 504) {
    if (/Ошибка прокси:/i.test(detail)) {
      return new PermEnergosbytError(detail, 'PROXY_ERROR');
    }
    return new PermEnergosbytError(
      `Сайт Пермэнергосбыта временно недоступен (HTTP ${response.status}). Попробуйте ещё раз через пару минут.`,
      'HTTP_UNAVAILABLE'
    );
  }
  return new PermEnergosbytError(`Сайт ответил HTTP ${response.status}${detail ? `: ${detail}` : ''}`, 'HTTP');
}

export class PermEnergosbytError extends Error {
  constructor(message, code = 'PE_ERROR') {
    super(message);
    this.name = 'PermEnergosbytError';
    this.code = code;
  }
}

export class AccountNotFoundError extends PermEnergosbytError {
  constructor(message = 'Лицевой счёт не найден') {
    super(message, 'ACCOUNT_NOT_FOUND');
    this.name = 'AccountNotFoundError';
  }
}

function cleanNumber(value) {
  return Number(String(value ?? '').replace(',', '.').replace(/[^\d.-]/g, ''));
}

function textOf(element) {
  return element ? element.textContent.replace(/\s+/g, ' ').trim() : '';
}

/**
 * Разбирает HTML, который сайт возвращает на action=measure_form.
 * @param {string} html
 * @returns {{
 *   accountId: string,
 *   address: string,
 *   meterType: string,
 *   meterNumber: string,
 *   tariffs: Array<{tariff: string, label: string, fieldName: string, previousValue: number, meterName: string}>,
 *   hiddenFields: Record<string, string>
 * }}
 */
export function parseMeasureForm(html) {
  if (!html || typeof html !== 'string') {
    throw new PermEnergosbytError('Пустой ответ сайта');
  }
  if (/Лицевой\s+сч[её]т\s+не\s+найден/i.test(html)) {
    throw new AccountNotFoundError();
  }
  if (typeof DOMParser === 'undefined') {
    throw new PermEnergosbytError('DOMParser недоступен');
  }

  const doc = new DOMParser().parseFromString(html, 'text/html');
  const accountIdInput = doc.querySelector('#account_id');
  if (!accountIdInput) {
    const alert = textOf(doc.querySelector('.alert'));
    if (alert) throw new PermEnergosbytError(alert);
    throw new AccountNotFoundError('Сайт не вернул форму показаний для этого счёта');
  }

  const addressMatch = html.match(/<strong>\s*Адрес:\s*<\/strong>\s*([^<]+)/i);
  const meterTypeMatch = html.match(/<b[^>]*class="type_name"[^>]*>([^<]+)/i);
  const meterNumberMatch = html.match(/№\s*(\d+)/);

  const form = doc.querySelector('#form-measure') || doc.querySelector('form.sendMeasuresForm');
  const inputs = form ? form.querySelectorAll('input[name]') : doc.querySelectorAll('input[name]');
  const hiddenFields = {};
  for (const input of inputs) {
    const name = input.getAttribute('name');
    if (!name) continue;
    if (name === 'account') continue;
    const type = (input.getAttribute('type') || 'text').toLowerCase();
    if (type === 'file' || type === 'checkbox') continue;
    if (name.startsWith('term') || name.startsWith('chkterm')) continue;
    hiddenFields[name] = input.value ?? '';
  }

  const tariffs = [];
  const rows = doc.querySelectorAll('tr');
  for (const row of rows) {
    const readingInput = row.querySelector('input.measure_input[name]');
    if (!readingInput) continue;
    const labelCell = row.querySelector('td');
    const prevCell = row.querySelector('td[id^="prev"]');
    if (!labelCell || !prevCell) continue;

    const labelText = textOf(labelCell);
    const tariffMatch = labelText.match(/\((T\d+)\)\s*(.*)/i);
    const tariff = tariffMatch ? tariffMatch[1].toUpperCase() : '';
    const label = tariffMatch ? tariffMatch[2].trim() : labelText;
    const previousValue = cleanNumber(prevCell.textContent);
    const meterNameInput = row.querySelector('input[id^="measure_name"]');
    const meterName = meterNameInput?.value
      || readingInput.getAttribute('data-measure-name')
      || (meterTypeMatch ? meterTypeMatch[1].trim() : '');

    tariffs.push({
      tariff,
      label,
      fieldName: readingInput.getAttribute('name'),
      previousValue: Number.isFinite(previousValue) ? previousValue : 0,
      meterName,
    });
  }

  if (!tariffs.length) {
    throw new PermEnergosbytError('В ответе сайта не найдены счётчики или тарифы');
  }

  return {
    accountId: accountIdInput.value || '',
    address: addressMatch ? addressMatch[1].trim() : '',
    meterType: meterTypeMatch ? meterTypeMatch[1].trim() : '',
    meterNumber: meterNumberMatch ? meterNumberMatch[1] : '',
    tariffs,
    hiddenFields,
  };
}

async function fetchWithTimeout(url, options, timeoutMs = 20000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    if (error && error.name === 'AbortError') {
      throw new PermEnergosbytError('Сайт не ответил за 20 секунд', 'TIMEOUT');
    }
    throw new PermEnergosbytError(`Ошибка соединения с сайтом: ${error.message}`, 'NETWORK');
  } finally {
    clearTimeout(timer);
  }
}

function assertAccount(account) {
  const value = String(account || '').trim();
  if (!/^\d{10,11}$/.test(value)) {
    throw new PermEnergosbytError('Лицевой счёт должен состоять из 10–11 цифр', 'BAD_ACCOUNT');
  }
  return value;
}

/**
 * Шаг 1: получить форму по лицевому счёту.
 */
export async function lookupMeasureForm(account, { proxyUrl = '' } = {}) {
  const accountNumber = assertAccount(account);
  const endpoint = resolveApiEndpoint(proxyUrl);
  const body = new URLSearchParams({ action: 'measure_form', account: accountNumber });
  const response = await fetchWithTimeout(endpoint, {
    method: 'POST',
    body,
    mode: 'cors',
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'follow',
  });
  const html = await response.text();
  if (!response.ok) {
    throw httpError(response, html);
  }
  return parseMeasureForm(html);
}

/**
 * Собирает тело save_measure. Вынесено отдельно, чтобы тестировать без сети.
 * @param {ReturnType<typeof parseMeasureForm>} form
 * @param {Record<string, number|string>} readings tariffs: {T1: 12345, T2: 6789}
 */
export function buildSubmitParams(form, readings) {
  if (!form || !form.hiddenFields) throw new PermEnergosbytError('Нет формы для отправки');
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(form.hiddenFields)) {
    params.set(name, value);
  }
  params.set('action', 'save_measure');

  for (const [tariff, value] of Object.entries(readings)) {
    const row = form.tariffs.find((item) => item.tariff === tariff);
    if (!row) {
      throw new PermEnergosbytError(`Тариф ${tariff} не найден в форме этого счёта`, 'TARIFF_MISMATCH');
    }
    params.set(row.fieldName, Number(value).toFixed(3));
  }
  return params;
}

/**
 * Шаг 2: отправить показания. Ответ сайта не считается подтверждением.
 */
export async function submitMeasureForm(form, readings, { proxyUrl = '' } = {}) {
  const params = buildSubmitParams(form, readings);
  const endpoint = resolveApiEndpoint(proxyUrl);
  const response = await fetchWithTimeout(endpoint, {
    method: 'POST',
    body: params,
    mode: 'cors',
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'follow',
  });
  const text = await response.text();
  if (!response.ok) {
    throw httpError(response, text);
  }
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  if (json && typeof json === 'object' && Object.prototype.hasOwnProperty.call(json, 'code_result')) {
    if (Number(json.code_result) !== 200) {
      const message = json.code_msg?.msg || 'Сайт не принял показания';
      throw new PermEnergosbytError(message, `PE_${json.code_result ?? 'ERROR'}`);
    }
    return { status: response.status, text, data: json.data || {} };
  }
  return { status: response.status, text };
}

export async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Проверка: заново читаем форму и смотрим, стали ли prev-значения
 * равны отправленным.
 */
export async function verifyReadings(account, readings, { attempts = 3, initialDelayMs = 1500, delayMs = 3500, proxyUrl = '' } = {}) {
  let form = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (attempt === 0 && initialDelayMs) await sleep(initialDelayMs);
    if (attempt > 0) await sleep(delayMs);
    form = await lookupMeasureForm(account, { proxyUrl });
    const matches = Object.entries(readings).every(([tariff, value]) => {
      const row = form.tariffs.find((item) => item.tariff === tariff);
      return row && Math.abs(row.previousValue - Number(value)) < 0.001;
    });
    if (matches) return { verified: true, form, attempts: attempt + 1 };
  }
  return { verified: false, form, attempts };
}

/**
 * Полный цикл: lookup -> проверка на понижение -> submit -> verify.
 * @param {string} account
 * @param {Record<string, number|string>} readings
 * @param {{onProgress?: (step: string, data?: any) => void}} options
 */
export async function submitAndVerify(account, readings, { onProgress, proxyUrl = '' } = {}) {
  const accountNumber = assertAccount(account);
  if (!readings || !Object.keys(readings).length) {
    throw new PermEnergosbytError('Нет показаний для отправки');
  }

  onProgress?.('lookup');
  const before = await lookupMeasureForm(accountNumber, { proxyUrl });

  for (const [tariff, value] of Object.entries(readings)) {
    const row = before.tariffs.find((item) => item.tariff === tariff);
    if (!row) {
      throw new PermEnergosbytError(`В форме счёта нет тарифа ${tariff}`, 'TARIFF_MISMATCH');
    }
    if (Number(value) < row.previousValue - 0.001) {
      throw new PermEnergosbytError(
        `Значение ${tariff} меньше предыдущего (${row.previousValue}). Сайт потребует отдельное подтверждение и фото — лучше передать вручную на сайте.`,
        'LOWER_THAN_PREVIOUS'
      );
    }
  }

  onProgress?.('submit');
  const submitted = await submitMeasureForm(before, readings, { proxyUrl });

  onProgress?.('verify');
  const verified = await verifyReadings(accountNumber, readings, { proxyUrl });

  return { before, submitted, ...verified };
}

export function getTariffRows(form, tariffs = null) {
  if (!form) return [];
  if (!tariffs) return form.tariffs;
  return tariffs.map((tariff) => form.tariffs.find((row) => row.tariff === tariff)).filter(Boolean);
}
