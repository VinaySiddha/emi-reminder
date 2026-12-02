import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import WebView, { WebViewMessageEvent, WebViewProps } from 'react-native-webview';

import { recognizePageImage } from '@/src/pdf/ocr';
import { PdfPages, PdfTextItem } from '@/src/pdf/parser';
import { buildPdfReaderHtml } from '@/src/pdf/readerHtml';

export interface PdfReaderRequest {
  id: number;
  base64: string;
  password?: string;
}

interface PdfReaderWebViewProps {
  request: PdfReaderRequest | null;
  onSuccess: (pages: PdfPages) => void;
  onProgress?: (pageNum: number, numPages: number) => void;
  onPasswordRequired: (incorrect: boolean) => void;
  onError: (message: string) => void;
}

export function PdfReaderWebView({
  request,
  onSuccess,
  onProgress,
  onPasswordRequired,
  onError,
}: PdfReaderWebViewProps) {
  const webViewRef = useRef<WebView<WebViewProps>>(null);
  const [ready, setReady] = useState(false);
  const lastDispatchedId = useRef<number | null>(null);
  const pagesBufferRef = useRef<PdfPages>([]);
  const ocrQueueRef = useRef<Promise<void>>(Promise.resolve());

  const html = useMemo(() => buildPdfReaderHtml(), []);

  useEffect(() => {
    if (!ready || !request || !webViewRef.current) return;
    if (lastDispatchedId.current === request.id) return;

    lastDispatchedId.current = request.id;
    pagesBufferRef.current = [];
    ocrQueueRef.current = Promise.resolve();

    const payload = JSON.stringify({
      type: 'PARSE_PDF',
      base64: request.base64,
      password: request.password,
    });
    // Use injectJavaScript for reliable large-payload delivery on both iOS and Android
    const escaped = JSON.stringify(payload);
    webViewRef.current.injectJavaScript(`window.__parsePdf(${escaped}); true;`);
  }, [ready, request]);

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === 'READY') {
        setReady(true);
      } else if (msg.type === 'PAGE') {
        const pageNum = Number(msg.pageNum) || 1;
        const numPages = Number(msg.numPages) || 1;
        const rawItems = (Array.isArray(msg.items) ? msg.items : []) as PdfTextItem[];
        const needsOcr = Boolean(msg.needsOcr);
        const imageBase64 = typeof msg.imageBase64 === 'string' ? msg.imageBase64 : null;
        const pageHeight = Number(msg.pageHeight) || 0;

        ocrQueueRef.current = ocrQueueRef.current.then(async () => {
          let finalItems = rawItems;
          if (needsOcr && imageBase64) {
            const ocrItems = await recognizePageImage(imageBase64, pageHeight);
            if (ocrItems.length > 0) {
              finalItems = ocrItems;
            }
          }
          pagesBufferRef.current[pageNum - 1] = finalItems;
          onProgress?.(pageNum, numPages);
        });
      } else if (msg.type === 'DONE') {
        ocrQueueRef.current = ocrQueueRef.current.then(() => {
          const completed = pagesBufferRef.current;
          pagesBufferRef.current = [];
          onSuccess(completed);
        });
      } else if (msg.type === 'SUCCESS') {
        // Legacy fallback
        onSuccess(msg.pages as PdfPages);
      } else if (msg.type === 'PASSWORD_REQUIRED') {
        pagesBufferRef.current = [];
        onPasswordRequired(Boolean(msg.incorrect));
      } else if (msg.type === 'ERROR') {
        pagesBufferRef.current = [];
        onError(typeof msg.message === 'string' ? msg.message : 'Failed to parse PDF.');
      }
    } catch {
      pagesBufferRef.current = [];
      onError('Unexpected response from PDF reader.');
    }
  };

  return (
    <View style={styles.hidden} pointerEvents="none">
      <WebView
        ref={webViewRef}
        source={{ html }}
        originWhitelist={['*']}
        javaScriptEnabled
        onMessage={handleMessage}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0,
    left: -100,
    top: -100,
  },
});
