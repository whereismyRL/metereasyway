/* Локальный OCR на телефоне через Tesseract.js (WASM).
 * Фото не покидает устройство; библиотека один раз загружается с CDN и кэшируется.
 */

import { digitsOnly } from './state.js';

const OCR_BASE = new URL('./ocr', document.baseURI).href;
const TESSERACT_SCRIPT = `${OCR_BASE}/tesseract.min.js`;
const WORKER_PATH = `${OCR_BASE}/worker.min.js`;
const CORE_PATH = OCR_BASE;
const LANG_PATH = OCR_BASE;
const OCR_INIT_TIMEOUT_MS = 30000;

let tesseractPromise = null;
let workerPromise = null;
let workerAttempt = 0;
let progressHandler = null;

function loadTesseract() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (!tesseractPromise) {
    tesseractPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = TESSERACT_SCRIPT;
      script.async = true;
      script.onload = () => {
        if (window.Tesseract) resolve(window.Tesseract);
        else reject(new Error('Tesseract загрузился, но объект не найден'));
      };
      script.onerror = () => {
        tesseractPromise = null;
        reject(new Error('Не удалось загрузить локальный OCR. Проверьте интернет при первом запуске.'));
      };
      document.head.appendChild(script);
    });
  }
  return tesseractPromise;
}

function createWorker() {
  if (!workerPromise) {
    const attempt = ++workerAttempt;
    workerPromise = (async () => {
      const Tesseract = await loadTesseract();
      const worker = await Tesseract.createWorker('eng', 1, {
        workerPath: WORKER_PATH,
        corePath: CORE_PATH,
        langPath: LANG_PATH,
        logger: (message) => {
          if (progressHandler) progressHandler(message);
        },
        errorHandler: (error) => console.warn('Tesseract error', error),
      });
      await worker.setParameters({
        tessedit_char_whitelist: '0123456789',
        tessedit_pageseg_mode: '7',
        preserve_interword_spaces: '1',
      });
      return worker;
    })().catch((error) => {
      if (workerAttempt === attempt) workerPromise = null;
      throw error;
    });
  }
  return workerPromise;
}

export async function warmUpOcr(onProgress) {
  progressHandler = onProgress || null;
  let timer = null;
  try {
    const worker = createWorker();
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('OCR_TIMEOUT')), OCR_INIT_TIMEOUT_MS);
    });
    await Promise.race([worker, timeout]);
    return true;
  } catch (error) {
    if (error?.message === 'OCR_TIMEOUT') {
      workerAttempt += 1;
      workerPromise = null;
    }
    console.warn('OCR warm-up failed', error);
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
    progressHandler = null;
  }
}

export function describeProgress(message) {
  if (!message) return '';
  const status = message.status || '';
  const progress = Number.isFinite(message.progress) ? Math.round(message.progress * 100) : null;
  const labels = {
    'loading tesseract core': 'Загружаю OCR',
    'initializing tesseract': 'Инициализирую OCR',
    'loading language traineddata': 'Загружаю данные языка',
    'initializing api': 'Готовлю распознавание',
    'recognizing text': 'Распознаю цифры',
  };
  const label = labels[status] || 'Готовлю OCR';
  return progress != null && progress > 0 ? `${label}… ${progress}%` : `${label}…`;
}

function otsuThreshold(gray) {
  const histogram = new Array(256).fill(0);
  for (let i = 0; i < gray.length; i += 1) histogram[gray[i]] += 1;
  const total = gray.length;
  let sum = 0;
  for (let i = 0; i < 256; i += 1) sum += i * histogram[i];
  let sumB = 0;
  let wB = 0;
  let maxVariance = 0;
  let threshold = 160;
  for (let i = 0; i < 256; i += 1) {
    wB += histogram[i];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += i * histogram[i];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const variance = wB * wF * (mB - mF) ** 2;
    if (variance > maxVariance) {
      maxVariance = variance;
      threshold = i;
    }
  }
  return threshold;
}

export function makeOcrVariant(source, mode = 'gray') {
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const sourceContext = source.getContext('2d', { willReadFrequently: true });
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const image = sourceContext.getImageData(0, 0, source.width, source.height);
  const data = image.data;
  const gray = new Uint8Array(source.width * source.height);
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    gray[p] = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
  }
  const threshold = mode === 'gray' ? 0 : otsuThreshold(gray);
  const contrast = 1.55;
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    let value = Math.max(0, Math.min(255, (gray[p] - 128) * contrast + 128));
    if (mode === 'threshold') value = value >= threshold ? 255 : 0;
    if (mode === 'invert') value = value >= threshold ? 0 : 255;
    data[i] = value;
    data[i + 1] = value;
    data[i + 2] = value;
    data[i + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

function normalizeOcr(text) {
  return String(text || '')
    .replace(/[Оо]/g, '0')
    .replace(/[Oo]/g, '0')
    .replace(/[Il|!]/g, '1')
    .replace(/[Ss]/g, '5')
    .replace(/[Bb]/g, '8')
    .replace(/[Zz]/g, '2')
    .replace(/[Gg]/g, '6')
    .replace(/[Tt]/g, '7');
}

function trimZeros(value) {
  return String(value || '').replace(/^0+(?=\d)/, '');
}

/**
 * Ищет в тексте OCR кандидатов на показание и сортирует их по правдоподобию.
 */
export function extractCandidates(text, meter) {
  const normalized = normalizeOcr(text);
  const groups = [];
  const seen = new Set();
  const addGroup = (digits, order) => {
    if (!digits || digits.length < 3 || digits.length > 12) return;
    const key = `${digits}@${order}`;
    if (seen.has(key)) return;
    seen.add(key);
    groups.push({ digits, order });
  };

  for (const match of normalized.matchAll(/\d(?:[\s.,:;-]*\d){2,11}/g)) {
    addGroup(digitsOnly(match[0]), match.index || 0);
  }
  for (const match of normalized.matchAll(/\d{3,12}/g)) {
    addGroup(match[0], match.index || 0);
  }

  const desired = Number(meter.digits) || 0;
  const values = new Map();

  const add = ({ value, raw, kind, groupLength, order }) => {
    const canonical = trimZeros(value);
    if (!canonical || canonical.length > 9) return;
    const numeric = Number(canonical);
    if (!Number.isFinite(numeric)) return;
    let score = 0;
    if (desired) {
      if (kind === 'exact' && groupLength === desired) score += 4;
      else if (kind === 'padded') score += 2;
      else if (kind === 'prefix' && meter.group === 'water' && groupLength === desired + 3) score += 5;
      else if (kind === 'suffix') score -= 2;
      const target = meter.group === 'water' ? desired + 3 : desired;
      if (kind === 'suffix') score -= 1;
      else score -= Math.min(2, Math.abs(groupLength - target) * 0.25);
    } else {
      score += Math.min(canonical.length, 6) * 0.1;
    }
    if (meter.lastValue != null) {
      const delta = numeric - meter.lastValue;
      if (delta >= 0) {
        score += 4;
        if (delta <= (meter.maxMonthly || Infinity)) score += 3;
        else if (meter.maxMonthly) score -= 6;
      } else {
        score -= 8;
      }
      if (delta === 0) score -= 1;
    } else {
      score += Math.min(canonical.length, 6) * 0.1;
    }
    const existing = values.get(canonical);
    if (!existing || score > existing.score) {
      values.set(canonical, { value: canonical, numeric, score, raw, kind, groupLength, order });
    }
  };

  for (const group of groups) {
    const digits = group.digits;
    if (desired && digits.length > desired) {
      add({ value: digits.slice(0, desired), raw: digits, kind: 'prefix', groupLength: digits.length, order: group.order });
      add({ value: digits.slice(-desired), raw: digits, kind: 'suffix', groupLength: digits.length, order: group.order });
    } else if (desired && digits.length < desired) {
      add({ value: digits.padStart(desired, '0'), raw: digits, kind: 'padded', groupLength: digits.length, order: group.order });
    } else {
      add({ value: digits, raw: digits, kind: 'exact', groupLength: digits.length, order: group.order });
    }
  }

  const candidates = [...values.values()].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.groupLength !== b.groupLength) return a.groupLength - b.groupLength;
    return Number(a.value) - Number(b.value);
  });

  return candidates.slice(0, 6);
}

export async function recognizeOcrCanvas(canvas, meter) {
  const worker = await createWorker();
  const result = await worker.recognize(canvas);
  return {
    candidates: extractCandidates(result.data.text, meter),
    text: result.data.text || '',
    confidence: Number(result.data.confidence) || 0,
  };
}
