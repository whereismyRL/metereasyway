/* Письмо в ТСЖ без сервера: готовим mailto-черновик.
 * Пользователь нажимает «Отправить» в Mail — это единственный ручной шаг.
 */

import { enabledMeters, formatReading, monthLabel, formatDate } from './state.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(value) {
  return EMAIL_RE.test(String(value || '').trim());
}

function replacePlaceholders(template, values) {
  return String(template || '').replace(/\{(\w+)\}/g, (match, key) => {
    return Object.prototype.hasOwnProperty.call(values, key) ? String(values[key] ?? '') : match;
  });
}

/**
 * Собирает письмо по текущим черновикам воды.
 * @returns {{ok: boolean, error?: string, to?: string, subject?: string, body?: string, lines?: string[]}}
 */
export function buildWaterEmail(state, now = new Date()) {
  const to = String(state.settings.tszhEmail || '').trim();
  if (!to) return { ok: false, error: 'Не указан email ТСЖ' };
  if (!isValidEmail(to)) return { ok: false, error: 'Email ТСЖ выглядит некорректно' };

  const meters = enabledMeters(state, 'water');
  if (!meters.length) return { ok: false, error: 'Нет включённых водяных счётчиков' };

  const lines = [];
  for (const meter of meters) {
    const digits = String(meter.draft || '').replace(/\D/g, '');
    if (!digits) return { ok: false, error: `Не заполнено: ${meter.label}` };
    lines.push(`${meter.label}: ${formatReading(meter, digits)}`);
  }

  const values = {
    month: monthLabel(now),
    date: formatDate(now),
    apartment: state.settings.apartment || '',
    name: state.settings.name || '',
  };

  const subject = replacePlaceholders(state.settings.emailSubject || 'Показания ИПУ, кв. {apartment}, {month}', values).trim();
  const header = replacePlaceholders(state.settings.emailHeader || '', values).trim();
  const footer = replacePlaceholders(state.settings.emailFooter || '', values).trim();

  const bodyParts = [];
  if (header) bodyParts.push(header);
  bodyParts.push(lines.join('\n'));
  if (footer) bodyParts.push(footer);

  return {
    ok: true,
    to,
    subject: subject || `Показания, ${values.month}`,
    body: bodyParts.join('\n\n'),
    lines,
  };
}

export function mailtoUrl({ to, subject, body }) {
  return `mailto:${String(to).trim()}?subject=${encodeURIComponent(subject || '')}&body=${encodeURIComponent(body || '')}`;
}

export function openMailto(email) {
  const url = mailtoUrl(email);
  window.location.href = url;
  return url;
}

/**
 * Запасной вариант: поделиться письмом и фотографиями через системный
 * share sheet (можно выбрать Mail). Работает не во всех браузерах.
 */
export async function shareWaterEmailWithPhotos(email, photos = []) {
  if (!navigator.share) {
    throw new Error('Системный «Поделиться» недоступен');
  }
  const files = photos.filter(Boolean);
  const payload = {
    title: email.subject,
    text: `Кому: ${email.to}\n\n${email.body}`,
  };
  if (files.length) {
    if (!navigator.canShare || !navigator.canShare({ files })) {
      throw new Error('Этот браузер не умеет делиться файлами');
    }
    payload.files = files;
  }
  await navigator.share(payload);
  return true;
}

export async function copyText(text) {
  const value = String(text ?? '');
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return true;
  }
  const area = document.createElement('textarea');
  area.value = value;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  const ok = document.execCommand('copy');
  area.remove();
  return ok;
}

export function peClipboardText(readings) {
  return Object.entries(readings)
    .map(([tariff, value]) => `${tariff}: ${value}`)
    .join('\n');
}
