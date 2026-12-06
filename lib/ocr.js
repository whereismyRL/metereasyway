/* OCR на телефоне через Tesseract.js (WASM).
 * Никаких облаков и API-ключей: фото не покидает устройство.
 */

import { digitsOnly } from './state.js';

const TESSERACT_VERSION = '5.1.1';
const CORE_VERSION = '5.1.1';
const CDN = 'https://cdn.jsdelivr.net/npm';
const TESSERACT_SCRIPT = `${CDN}/tesseract.js@${TESSERACT_VERSION}/dist/tesseract.min.js`;
const WORKER_PATH = `${CDN}/tesseract.js@${TESSERACT_VERSION}/dist/worker.min.js`;
const CORE_PATH = `${CDN}/tesseract.js-core@${CORE_VERSION}`;
const LANG_PATH = 'https://tessdata.projectnaptha.com/4.0.0';

let tesseractPromise = null;
let workerPromise = null;
let queue = Promise.resolve();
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
        reject(new Error('Не удалось загрузить OCR. Проверьте интернет.'));
      };
      document.head.appendChild(script);
    });
  }
  return tesseractPromise;
}

function createWorker() {
  if (!workerPromise) {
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
        tessedit_pageseg_mode: '6',
        preserve_interword_spaces: '1',
      });
      return worker;
    })().catch((error) => {
      workerPromise = null;
      throw error;
    });
  }
  return workerPromise;
}

export async function warmUpOcr() {
  try {
    await createWorker();
    return true;
  } catch (error) {
    console.warn('OCR warm-up failed', error);
    return false;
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

async function fileToCanvas(file, maxSide = 1500) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    bitmap = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Не удалось открыть фото'));
      image.src = URL.createObjectURL(file);
    });
  }
  const width = bitmap.width || bitmap.naturalWidth;
  const height = bitmap.height || bitmap.naturalHeight;
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  if (typeof bitmap.close === 'function') bitmap.close();
  return canvas;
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

function makeVariant(source, mode) {
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const sourceContext = source.getContext('2d', { willReadFrequently: true });
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const image = sourceContext.getImageData(0, 0, source.width, source.height);
  const data = image.data;
  const gray = new Uint8Array(source.width * source.height);
  let total = 0;
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    const value = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    gray[p] = value;
    total += value;
  }
  const mean = total / gray.length;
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
  return { canvas, mean };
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

/**
 * Ищет в тексте OCR кандидатов на показание и сортирует их по правдоподобию.
 */
export function extractCandidates(text, meter) {
  const normalized = normalizeOcr(text);
  const groups = [];
  const seen = new Set();
  const addGroup = (digits, order) => {
    if (digits.length < 3 || digits.length > 12 || seen.has(digits)) return;
    seen.add(digits);
    groups.push({ digits, order });
  };

  for (const match of normalized.matchAll(/\d(?:[\s.,:;-]*\d){2,}/g)) {
    addGroup(digitsOnly(match[0]), match.index || 0);
  }
  for (const match of normalized.matchAll(/\d{3,12}/g)) {
    addGroup(match[0], match.index || 0);
  }

  const desired = Number(meter.digits) || 0;
  const values = new Map();

  const add = ({ value, raw, kind, groupLength, order }) => {
    if (!value || value.length < 3 || value.length > 9) return;
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return;
    let score = 0;
    if (desired) {
      if (value.length === desired) score += 3;
      else score -= 1;
    }
    if (kind === 'prefix') score += 1;
    if (kind === 'padded') score -= 1;
    if (!desired || (kind === 'exact' && groupLength === desired)) score += 1;
    // Для воды 5 чёрных + 3 красных — самый правдоподобный формат.
    if (meter.group === 'water' && desired && groupLength === desired + 3) score += 2;
    if (desired && groupLength > desired + 4) score -= 2;
    // Штраф за длину группы: для воды цель — desired+3, для ЭЭ — desired.
    if (desired) {
      const target = meter.group === 'water' ? desired + 3 : desired;
      score -= Math.abs(groupLength - target) * 0.25;
    }
    if (meter.lastValue != null) {
      const delta = numeric - meter.lastValue;
      if (delta >= 0) score += 4;
      else score -= 6;
      if (delta >= 0 && delta <= (meter.maxMonthly || Infinity)) score += 2;
      else if (delta > (meter.maxMonthly || Infinity)) score -= 2;
      if (delta === 0) score -= 1;
    } else {
      score += Math.min(value.length, 6) * 0.1;
    }
    const existing = values.get(value);
    if (!existing || score > existing.score) {
      values.set(value, { value, numeric, score, raw, kind, groupLength, order });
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

async function recognizeCanvas(worker, canvas, meter, onProgress) {
  progressHandler = onProgress;
  try {
    await worker.setParameters({
      tessedit_char_whitelist: '0123456789',
      tessedit_pageseg_mode: '6',
    });
    let result = await worker.recognize(canvas);
    let candidates = extractCandidates(result.data.text, meter);

    if (!candidates.length) {
      await worker.setParameters({
        tessedit_char_whitelist: '0123456789',
        tessedit_pageseg_mode: '11',
      });
      result = await worker.recognize(canvas);
      candidates = extractCandidates(result.data.text, meter);
    }

    return {
      candidates,
      text: result.data.text || '',
      confidence: Number(result.data.confidence) || 0,
    };
  } finally {
    progressHandler = null;
  }
}

async function recognizeNow(file, meter, onProgress) {
  onProgress?.({ status: 'loading image', progress: 0 });
  const source = await fileToCanvas(file);
  const variants = [
    { name: 'gray', ...makeVariant(source, 'gray') },
    { name: 'threshold', ...makeVariant(source, 'threshold') },
    { name: 'invert', ...makeVariant(source, 'invert') },
  ];

  const worker = await createWorker();
  let best = null;

  for (const variant of variants) {
    const result = await recognizeCanvas(worker, variant.canvas, meter, onProgress);
    const candidate = result.candidates[0] || null;
    const candidateScore = candidate ? candidate.score : -100;
    if (!best || candidateScore > best.candidateScore) {
      best = {
        ...result,
        variant: variant.name,
        candidateScore,
        best: candidate,
      };
    }
    if (candidate && candidate.score >= 7) break;
  }

  return {
    candidates: best?.candidates || [],
    best: best?.best || null,
    text: best?.text || '',
    confidence: best?.confidence || 0,
    variant: best?.variant || '',
  };
}

/**
 * Ставит распознавание в очередь (один Tesseract worker).
 */
export function recognizeImage(file, meter, onProgress) {
  const run = () => recognizeNow(file, meter, onProgress);
  const next = queue.then(run, run);
  queue = next.catch(() => {});
  return next;
}
