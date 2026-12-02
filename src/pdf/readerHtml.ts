import { PDFJS_LIB_B64, PDFJS_WORKER_B64 } from './pdfjsBundle';

export function buildPdfReaderHtml(): string {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body>
<script type="module">
  const PDFJS_LIB_B64 = "${PDFJS_LIB_B64}";
  const PDFJS_WORKER_B64 = "${PDFJS_WORKER_B64}";

  function b64ToBytes(b64) {
    const bin = atob(b64);
    const len = bin.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }

  function postToRN(payload) {
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(JSON.stringify(payload));
    }
  }

  function isSparseOrGarbled(items) {
    let nonEmpty = 0;
    let totalChars = 0;
    let badChars = 0;
    for (let i = 0; i < items.length; i++) {
      const s = items[i].str;
      if (s && s.trim().length > 0) {
        nonEmpty++;
        for (let j = 0; j < s.length; j++) {
          totalChars++;
          const code = s.charCodeAt(j);
          if (code === 0xFFFD || (code < 32 && code !== 10 && code !== 13 && code !== 9)) {
            badChars++;
          }
        }
      }
    }
    if (nonEmpty < 20) return true;
    return totalChars > 0 && (badChars / totalChars) > 0.25;
  }

  let pdfjsLib = null;

  async function initPdfJs() {
    try {
      const workerBlob = new Blob([b64ToBytes(PDFJS_WORKER_B64)], { type: 'application/javascript' });
      const workerUrl = URL.createObjectURL(workerBlob);
      await import(workerUrl);

      const libBlob = new Blob([b64ToBytes(PDFJS_LIB_B64)], { type: 'application/javascript' });
      const libUrl = URL.createObjectURL(libBlob);
      pdfjsLib = await import(libUrl);
      postToRN({ type: 'READY' });
    } catch (err) {
      postToRN({ type: 'ERROR', message: 'Failed to initialize PDF engine: ' + (err && err.message ? err.message : String(err)) });
    }
  }

  async function renderPageToJpegBase64(page) {
    const viewport = page.getViewport({ scale: 1.5 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext('2d');
    try {
      await page.render({ canvasContext: ctx, viewport }).promise;
      return {
        imageBase64: canvas.toDataURL('image/jpeg', 0.82),
        pageHeight: viewport.height / 1.5,
      };
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  async function extractPdf(base64, password) {
    if (!pdfjsLib) {
      postToRN({ type: 'ERROR', message: 'PDF engine not ready yet.' });
      return;
    }

    let loadingTask = null;
    let pdf = null;
    try {
      const data = b64ToBytes(base64);
      loadingTask = pdfjsLib.getDocument({
        data,
        password: password || undefined,
      });

      pdf = await loadingTask.promise;
      const numPages = pdf.numPages;

      // Process one page at a time and release memory after each page
      for (let pageNum = 1; pageNum <= numPages; pageNum++) {
        const page = await pdf.getPage(pageNum);
        let items = [];
        let needsOcr = false;
        let imageBase64 = null;
        let pageHeight = 0;

        try {
          const content = await page.getTextContent();
          items = content.items.map((item) => ({
            str: item.str || '',
            x: Array.isArray(item.transform) ? item.transform[4] : 0,
            y: Array.isArray(item.transform) ? item.transform[5] : 0,
            width: typeof item.width === 'number' ? item.width : 0,
          }));

          needsOcr = isSparseOrGarbled(items);
          if (needsOcr) {
            const rendered = await renderPageToJpegBase64(page);
            imageBase64 = rendered.imageBase64;
            pageHeight = rendered.pageHeight;
          }
        } finally {
          if (typeof page.cleanup === 'function') {
            page.cleanup();
          }
        }

        postToRN({
          type: 'PAGE',
          pageNum,
          numPages,
          items,
          needsOcr,
          imageBase64,
          pageHeight,
        });
      }

      postToRN({ type: 'DONE', numPages });
    } catch (err) {
      if (err && err.name === 'PasswordException') {
        postToRN({
          type: 'PASSWORD_REQUIRED',
          incorrect: err.code === 2,
        });
      } else {
        postToRN({
          type: 'ERROR',
          message: err && err.message ? err.message : 'Unable to read PDF.',
        });
      }
    } finally {
      if (pdf && typeof pdf.cleanup === 'function') {
        try { await pdf.cleanup(); } catch {}
      }
      if (pdf && typeof pdf.destroy === 'function') {
        try { await pdf.destroy(); } catch {}
      }
      if (loadingTask && typeof loadingTask.destroy === 'function') {
        try { await loadingTask.destroy(); } catch {}
      }
    }
  }

  window.__parsePdf = function(rawJson) {
    try {
      const msg = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
      if (msg && msg.type === 'PARSE_PDF') {
        extractPdf(msg.base64, msg.password);
      }
    } catch (err) {
      postToRN({ type: 'ERROR', message: 'Invalid message payload.' });
    }
  };

  document.addEventListener('message', function(event) {
    window.__parsePdf(event.data);
  });
  window.addEventListener('message', function(event) {
    window.__parsePdf(event.data);
  });

  initPdfJs();
</script>
</body>
</html>`;
}
