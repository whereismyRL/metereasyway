#!/usr/bin/env python3
"""Собирает parser-test.html с встроенными фикстурами формы."""

from __future__ import annotations

import base64
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FIXTURES = [
    ("fixture-1", "1 тариф", 1),
    ("fixture-2", "2 тарифа", 2),
    ("fixture-3", "3 тарифа", 3),
]

blocks = []
for fixture_id, title, tariffs in FIXTURES:
    source = ROOT / "tests" / "fixtures" / f"measure_form_{tariffs}_tariff.html"
    content = base64.b64encode(source.read_bytes()).decode("ascii")
    blocks.append(f'<script type="text/plain" id="{fixture_id}" data-tariffs="{tariffs}" data-title="{title}">{content}</script>')

page = """<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Тест парсера Пермэнергосбыта</title>
<style>
  body { font: 15px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; margin: 0; padding: 24px; background: #f3f6f5; color: #10201d; }
  main { max-width: 900px; margin: 0 auto; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  p.lead { color: #5f726e; margin: 0 0 20px; }
  .case { background: #fff; border: 1px solid #e1e9e7; border-radius: 16px; padding: 16px; margin-bottom: 12px; box-shadow: 0 8px 20px rgba(16,32,29,.06); }
  .case h2 { font-size: 16px; margin: 0 0 8px; display: flex; align-items: center; gap: 8px; }
  .badge { padding: 3px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; text-transform: uppercase; }
  .badge.ok { color: #15803d; background: #dcfce7; }
  .badge.fail { color: #b91c1c; background: #fee2e2; }
  pre { margin: 8px 0 0; padding: 10px; overflow-x: auto; background: #f6f9f8; border: 1px solid #e1e9e7; border-radius: 10px; font-size: 12px; }
  .checks { margin: 8px 0 0; padding: 0; list-style: none; font-size: 13px; }
  .checks li { margin: 2px 0; }
  .checks .yes { color: #15803d; }
  .checks .no { color: #b91c1c; }
  button { margin-top: 12px; padding: 9px 14px; border: 0; border-radius: 10px; background: #0f766e; color: #fff; font-weight: 650; }
</style>
</head>
<body>
<main>
  <h1>Тест парсера Пермэнергосбыта</h1>
  <p class="lead">Фикстуры встроены в страницу. Проверяются тарифы, предыдущие значения, скрытые поля и тело save_measure. Сеть не используется.</p>
  <button type="button" id="run">Прогнать тесты</button>
  <div id="results"></div>
</main>
__FIXTURES__
<script type="module">
  import { parseMeasureForm, buildSubmitParams, AccountNotFoundError } from './lib/permenergosbyt.js';

  const results = document.getElementById('results');

  function check(label, actual, expected) {
    const ok = JSON.stringify(actual) === JSON.stringify(expected);
    return { ok, html: `<li class="${ok ? 'yes' : 'no'}">${ok ? '✓' : '✗'} ${label}: ${ok ? '' : `получено ${JSON.stringify(actual)}, ожидалось ${JSON.stringify(expected)}`}</li>` };
  }

  function fixtureHtml(id) {
    const base64 = document.getElementById(id).textContent.trim();
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
    return new TextDecoder('utf-8').decode(bytes);
  }

  function renderCase(id, title, fn) {
    const html = fixtureHtml(id);
    const checks = [];
    let detail = '';
    try {
      fn(html, checks, (value) => { detail = value; });
    } catch (error) {
      checks.push({ ok: false, html: `<li class="no">✗ Исключение: ${error.message}</li>` });
    }
    const ok = checks.length > 0 && checks.every((item) => item.ok);
    results.insertAdjacentHTML('beforeend', `
      <section class="case">
        <h2>${title} <span class="badge ${ok ? 'ok' : 'fail'}">${ok ? 'pass' : 'fail'}</span></h2>
        <ul class="checks">${checks.map((item) => item.html).join('')}</ul>
        ${detail ? `<pre>${detail}</pre>` : ''}
      </section>
    `);
  }

  function run() {
    results.innerHTML = '';
    for (const id of ['fixture-1', 'fixture-2', 'fixture-3']) {
      const element = document.getElementById(id);
      const tariffs = Number(element.dataset.tariffs);
      renderCase(id, element.dataset.title, (html, checks, setDetail) => {
        const form = parseMeasureForm(html);
        checks.push(check('accountId', form.accountId, '10000001'));
        checks.push(check('type', form.meterType, 'Электроэнергия'));
        checks.push(check('number', form.meterNumber, '100001'));
        checks.push(check('tariffs', form.tariffs.map((row) => [row.tariff, row.previousValue, row.fieldName]), [
          ['T1', 10000, 'term99999999i2'],
          ['T2', 20000, 'term99999999i3'],
          ['T3', 20000, 'term99999999i4'],
        ].slice(0, tariffs)));
        const allReadings = { T1: 11111, T2: 22222, T3: 33333 };
        const readings = {};
        for (let index = 1; index <= tariffs; index += 1) readings[`T${index}`] = allReadings[`T${index}`];
        const params = buildSubmitParams(form, readings);
        checks.push(check('action', params.get('action'), 'save_measure'));
        checks.push(check('account_id', params.get('account_id'), '10000001'));
        checks.push(check('term1', params.get('term99999999i2'), '11111.000'));
        if (tariffs >= 2) checks.push(check('term2', params.get('term99999999i3'), '22222.000'));
        if (tariffs >= 3) checks.push(check('term3', params.get('term99999999i4'), '33333.000'));
        setDetail(JSON.stringify({ form, params: Object.fromEntries(params) }, null, 2));
      });
    }

    renderCase('fixture-1', 'Ошибка: счёт не найден', (html, checks) => {
      let threw = '';
      try {
        parseMeasureForm('<div class="alert">Лицевой счет не найден!</div>');
      } catch (error) {
        threw = error instanceof AccountNotFoundError ? 'AccountNotFoundError' : error.name;
      }
      checks.push(check('error', threw, 'AccountNotFoundError'));
    });
  }

  document.getElementById('run').addEventListener('click', run);
  run();
</script>
</body>
</html>
"""

(Path(__file__).resolve().parent.parent / "parser-test.html").write_text(
    page.replace("__FIXTURES__", "\n".join(blocks)), encoding="utf-8"
)
print("parser-test.html готов")
