/* Cloudflare Worker: прокси к публичной форме Пермэнергосбыта.
 *
 * Зачем: сайт lk.permenergosbyt.ru блокирует запросы с чужим Origin
 * (HTTP 403), а также требует csrftoken. Воркер получает csrftoken и
 * сессионную cookie со страницы формы, затем пересылает запрос на сайт
 * без браузерного Origin и возвращает HTML приложению с CORS-заголовками.
 *
 * Разрешены только два действия публичной формы:
 *   action=measure_form  — получение формы и предыдущих показаний
 *   action=save_measure  — отправка показаний
 * Произвольные URL не проксируются.
 */

const PE_BASE = 'https://lk.permenergosbyt.ru';
const PE_PAGE_URL = `${PE_BASE}/personal/measure_without_auth`;
const PE_API_URL = `${PE_BASE}/bb/ShowProc2/web.lk_redirect_measure_without_auth`;
const UPSTREAM_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const ALLOWED_ACTIONS = new Set(['measure_form', 'save_measure']);
const MAX_BODY_BYTES = 20000;

function isAllowedOrigin(origin) {
  if (!origin) return true;
  const normalized = origin.trim().toLowerCase();
  if (normalized === 'https://whereismyrl.github.io') return true;
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalized);
}

function corsHeaders(origin) {
  const headers = new Headers();
  if (origin && isAllowedOrigin(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Vary', 'Origin');
  } else if (!origin) {
    headers.set('Access-Control-Allow-Origin', '*');
  }
  headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Content-Type');
  headers.set('Access-Control-Max-Age', '86400');
  return headers;
}

function textResponse(message, status, origin) {
  const headers = corsHeaders(origin);
  headers.set('Content-Type', 'text/plain; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  return new Response(message, { status, headers });
}

function extractCookies(response) {
  const values = typeof response.headers.getSetCookie === 'function'
    ? response.headers.getSetCookie()
    : [response.headers.get('set-cookie') || ''];
  return values
    .map((value) => String(value || '').split(';')[0].trim())
    .filter(Boolean)
    .join('; ');
}

async function loadSiteSession() {
  const response = await fetch(PE_PAGE_URL, {
    method: 'GET',
    headers: {
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'ru-RU,ru;q=0.9',
      'User-Agent': UPSTREAM_UA,
    },
    redirect: 'follow',
  });
  if (!response.ok) {
    throw new Error(`Страница формы ответила HTTP ${response.status}`);
  }
  const html = await response.text();
  const match = html.match(/name=["']csrftoken["']\s+value=["']([^"']+)["']/i);
  if (!match) {
    throw new Error('На странице формы не найден csrftoken');
  }
  return { token: match[1], cookie: extractCookies(response) };
}

async function proxyFormRequest(params, session) {
  const payload = new URLSearchParams(params);
  payload.set('csrftoken', session.token);
  const headers = {
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'ru-RU,ru;q=0.9',
    'Content-Type': 'application/x-www-form-urlencoded',
    'Origin': PE_BASE,
    'Referer': PE_PAGE_URL,
    'User-Agent': UPSTREAM_UA,
  };
  if (session.cookie) headers.Cookie = session.cookie;
  return fetch(PE_API_URL, {
    method: 'POST',
    headers,
    body: payload.toString(),
    redirect: 'follow',
  });
}

export default {
  async fetch(request) {
    const origin = request.headers.get('Origin') || '';
    if (!isAllowedOrigin(origin)) {
      return textResponse('Origin not allowed', 403, '');
    }
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    if (request.method !== 'POST') {
      return textResponse('Method not allowed', 405, origin);
    }

    const rawBody = await request.text();
    if (rawBody.length > MAX_BODY_BYTES) {
      return textResponse('Request body too large', 413, origin);
    }
    const params = new URLSearchParams(rawBody);
    const action = params.get('action') || '';
    if (!ALLOWED_ACTIONS.has(action)) {
      return textResponse('Unsupported action', 400, origin);
    }

    try {
      const session = await loadSiteSession();
      const upstream = await proxyFormRequest(params, session);
      const body = await upstream.text();
      const headers = corsHeaders(origin);
      headers.set('Content-Type', 'text/html; charset=utf-8');
      headers.set('Cache-Control', 'no-store');
      return new Response(body, { status: upstream.status, headers });
    } catch (error) {
      return textResponse(`Ошибка прокси: ${error?.message || error}`, 502, origin);
    }
  },
};
