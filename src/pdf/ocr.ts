import { NativeModules } from 'react-native';

import { PdfTextItem } from './parser';

interface NativeOcrModule {
  recognizeBase64: (imageBase64: string, pageHeight: number) => Promise<PdfTextItem[]>;
}

const nativeOcr: NativeOcrModule | undefined = NativeModules.EmiOcrModule;

/**
 * Checks whether extracted text items from a PDF page are too sparse or garbled,
 * indicating a scanned or custom-encoded page that needs OCR.
 */
export function isPageSparseOrGarbled(items: PdfTextItem[]): boolean {
  const nonEmpty = items.filter((it) => it.str.trim().length > 0);
  if (nonEmpty.length < 20) {
    return true;
  }

  let totalChars = 0;
  let badChars = 0;
  for (const it of nonEmpty) {
    for (const ch of it.str) {
      totalChars += 1;
      const code = ch.charCodeAt(0);
      if (ch === '\uFFFD' || (code < 32 && ch !== '\n' && ch !== '\r' && ch !== '\t')) {
        badChars += 1;
      }
    }
  }

  return totalChars > 0 && badChars / totalChars > 0.25;
}

/**
 * Runs on-device platform OCR (Google ML Kit on Android, Apple Vision on iOS)
 * on a single rendered page image. Returns [] if native OCR is unavailable (e.g. Expo Go).
 */
export async function recognizePageImage(
  imageBase64: string,
  pageHeight: number
): Promise<PdfTextItem[]> {
  if (!nativeOcr || typeof nativeOcr.recognizeBase64 !== 'function') {
    return [];
  }
  try {
    const items = await nativeOcr.recognizeBase64(imageBase64, pageHeight);
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}
