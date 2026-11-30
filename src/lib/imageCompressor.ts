const MAX_INPUT_FILE_BYTES = 15 * 1024 * 1024; // 15 MB
const TARGET_MAX_DATA_URL_LENGTH = 300_000; // ~220 KB binary
const HARD_MAX_DATA_URL_LENGTH = 850_000; // Bezpieczny margines pod limit 900 000 znaków w firestore.rules

export interface CompressedBlogImageResult {
  dataUrl: string;
  sizeKb: number;
  width: number;
  height: number;
}

interface LoadedImageSource {
  drawable: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}

function fitDimensions(
  srcWidth: number,
  srcHeight: number,
  maxWidth: number,
  maxHeight: number
): { width: number; height: number } {
  const ratio = Math.min(1, maxWidth / srcWidth, maxHeight / srcHeight);
  return {
    width: Math.max(1, Math.round(srcWidth * ratio)),
    height: Math.max(1, Math.round(srcHeight * ratio)),
  };
}

function computeDataUrlSizeKb(dataUrl: string): number {
  const commaIndex = dataUrl.indexOf(',');
  const base64 = commaIndex >= 0 ? dataUrl.slice(commaIndex + 1) : dataUrl;
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  const bytes = Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
  return Math.max(1, Math.round(bytes / 1024));
}

function detectPreferredMimeType(): 'image/webp' | 'image/jpeg' {
  const probe = document.createElement('canvas');
  probe.width = 1;
  probe.height = 1;
  try {
    const testUrl = probe.toDataURL('image/webp', 0.8);
    if (testUrl.startsWith('data:image/webp')) {
      return 'image/webp';
    }
  } catch {
    // Fallback poniżej
  }
  return 'image/jpeg';
}

async function loadImageViaElement(file: File): Promise<LoadedImageSource> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(new Error('Nie udało się odczytać wybranego pliku graficznego.'));
      el.src = objectUrl;
    });

    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) {
      URL.revokeObjectURL(objectUrl);
      throw new Error('Wybrany obraz ma nieprawidłowe wymiary.');
    }

    return {
      drawable: img,
      width,
      height,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

async function loadImageSource(file: File): Promise<LoadedImageSource> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      if (bitmap.width > 0 && bitmap.height > 0) {
        return {
          drawable: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          cleanup: () => bitmap.close(),
        };
      }
      bitmap.close();
    } catch {
      // Fallback do HTMLImageElement + ObjectURL (np. SVG lub starsze dekodery)
    }
  }
  return loadImageViaElement(file);
}

function renderToDataUrl(
  source: LoadedImageSource,
  width: number,
  height: number,
  mimeType: 'image/webp' | 'image/jpeg',
  quality: number
): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Przeglądarka nie obsługuje przetwarzania obrazów (Canvas 2D).');
  }

  if (mimeType === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source.drawable, 0, 0, width, height);

  return canvas.toDataURL(mimeType, quality);
}

/**
 * Kompresuje i skaluje zdjęcie w przeglądarce przed zapisem w Firestore
 * (bez użycia Firebase Storage i bez przekraczania limitu 900 000 znaków w firestore.rules).
 */
export async function compressBlogImage(
  file: File
): Promise<CompressedBlogImageResult> {
  if (!file || !file.type.startsWith('image/')) {
    throw new Error('Wybrany plik nie jest obrazem. Wybierz plik JPG, PNG lub WebP.');
  }

  if (file.size > MAX_INPUT_FILE_BYTES) {
    throw new Error('Wybrany plik jest zbyt duży (maksymalnie 15 MB). Wybierz mniejsze zdjęcie.');
  }

  const source = await loadImageSource(file);

  try {
    const mimeType = detectPreferredMimeType();

    const compressionStages: Array<{
      maxWidth: number;
      maxHeight: number;
      qualities: number[];
    }> = [
      { maxWidth: 1200, maxHeight: 900, qualities: [0.8, 0.72, 0.64, 0.55] },
      { maxWidth: 900, maxHeight: 675, qualities: [0.72, 0.64, 0.55] },
      { maxWidth: 720, maxHeight: 540, qualities: [0.64, 0.55] },
    ];

    let bestResult: CompressedBlogImageResult | null = null;

    for (const stage of compressionStages) {
      const { width, height } = fitDimensions(
        source.width,
        source.height,
        stage.maxWidth,
        stage.maxHeight
      );

      for (const quality of stage.qualities) {
        const dataUrl = renderToDataUrl(source, width, height, mimeType, quality);
        const candidate: CompressedBlogImageResult = {
          dataUrl,
          sizeKb: computeDataUrlSizeKb(dataUrl),
          width,
          height,
        };

        if (!bestResult || candidate.dataUrl.length < bestResult.dataUrl.length) {
          bestResult = candidate;
        }

        if (candidate.dataUrl.length <= TARGET_MAX_DATA_URL_LENGTH) {
          return candidate;
        }
      }
    }

    if (!bestResult || bestResult.dataUrl.length > HARD_MAX_DATA_URL_LENGTH) {
      throw new Error(
        'Zdjęcie jest zbyt duże nawet po kompresji. Wybierz mniejszy plik graficzny.'
      );
    }

    return bestResult;
  } finally {
    source.cleanup();
  }
}
