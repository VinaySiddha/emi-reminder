import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import WebView, { WebViewMessageEvent, WebViewProps } from 'react-native-webview';

import { PdfPages } from '@/src/pdf/parser';
import { buildPdfReaderHtml } from '@/src/pdf/reader.html';

export interface PdfReaderRequest {
  id: number;
  base64: string;
  password?: string;
}

interface PdfReaderWebViewProps {
  request: PdfReaderRequest | null;
  onSuccess: (pages: PdfPages) => void;
  onPasswordRequired: (incorrect: boolean) => void;
  onError: (message: string) => void;
}

export function PdfReaderWebView({
  request,
  onSuccess,
  onPasswordRequired,
  onError,
}: PdfReaderWebViewProps) {
  const webViewRef = useRef<WebView<WebViewProps>>(null);
  const [ready, setReady] = useState(false);
  const lastDispatchedId = useRef<number | null>(null);

  const html = useMemo(() => buildPdfReaderHtml(), []);

  useEffect(() => {
    if (!ready || !request || !webViewRef.current) return;
    if (lastDispatchedId.current === request.id) return;

    lastDispatchedId.current = request.id;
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
      } else if (msg.type === 'SUCCESS') {
        onSuccess(msg.pages as PdfPages);
      } else if (msg.type === 'PASSWORD_REQUIRED') {
        onPasswordRequired(Boolean(msg.incorrect));
      } else if (msg.type === 'ERROR') {
        onError(typeof msg.message === 'string' ? msg.message : 'Failed to parse PDF.');
      }
    } catch {
      onError('Unexpected response from PDF reader.');
    }
  };

  return (
    <View style={styles.hidden} pointerEvents="none">
      <WebView<WebViewProps>
        ref={webViewRef}
        source={{ html }}
        originWhitelist={['*']}
        javaScriptEnabled
        onMessage={handleMessage}
        allowFileAccess={false}
        allowUniversalAccessFromFileURLs={false}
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
    left: -9999,
    top: -9999,
  },
});
