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

  async function extractPdf(base64, password) {
    if (!pdfjsLib) {
      postToRN({ type: 'ERROR', message: 'PDF engine not ready yet.' });
      return;
    }

    try {
      const data = b64ToBytes(base64);
      const loadingTask = pdfjsLib.getDocument({
        data,
        password: password || undefined,
      });

      const pdf = await loadingTask.promise;
      const pages = [];

      for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
        const page = await pdf.getPage(pageNum);
        const content = await page.getTextContent();
        const items = content.items.map((item) => ({
          str: item.str || '',
          x: Array.isArray(item.transform) ? item.transform[4] : 0,
          y: Array.isArray(item.transform) ? item.transform[5] : 0,
          width: typeof item.width === 'number' ? item.width : 0,
        }));
        pages.push(items);
      }

      postToRN({ type: 'SUCCESS', pages });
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
