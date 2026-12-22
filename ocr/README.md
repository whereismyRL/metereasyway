# OCR-ассеты

Локальные файлы для распознавания показаний (Tesseract.js 5.1.1):

- `tesseract.min.js`, `worker.min.js` — Tesseract.js 5.1.1;
- `tesseract-core-simd-lstm.wasm.js`, `tesseract-core-lstm.wasm.js` — Tesseract.js-core 5.1.1;
- `eng.traineddata.gz` — быстрая английская модель `tessdata_fast` (только цифры).

Файлы лежат рядом с приложением, чтобы iPhone не зависел от внешних CDN.
Лицензия — Apache 2.0, см. `LICENSE.md`.
