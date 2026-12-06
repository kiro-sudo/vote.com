import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage } from './firebase';

const ALLOWED_INPUT_TYPES = [
  'image/webp',
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/avif',
];
const MAX_INPUT_BYTES = 5 * 1024 * 1024;
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
const MAX_FALLBACK_DATA_URL_LENGTH = 170000;

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Invalid image file'));
    };
    img.src = objectUrl;
  });
}

function renderToCanvas(
  img: HTMLImageElement,
  maxDim: number
): { canvas: HTMLCanvasElement; width: number; height: number } {
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas context unavailable');
  }
  ctx.drawImage(img, 0, 0, width, height);
  return { canvas, width, height };
}

function canvasToWebpBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob || blob.type !== 'image/webp') {
          reject(new Error('This browser could not encode the image as WebP.'));
          return;
        }
        resolve(blob);
      },
      'image/webp',
      quality
    );
  });
}

async function convertFileToWebpBlob(file: File): Promise<Blob> {
  if (file.type === 'image/webp' && file.size <= 512 * 1024) {
    return file;
  }
  const img = await loadImageFromFile(file);
  const attempts: Array<[number, number]> = [
    [1280, 0.85],
    [1024, 0.78],
    [800, 0.7],
  ];
  for (const [maxDim, quality] of attempts) {
    const { canvas } = renderToCanvas(img, maxDim);
    const blob = await canvasToWebpBlob(canvas, quality);
    if (blob.size <= MAX_UPLOAD_BYTES) {
      return blob;
    }
  }
  throw new Error('Converted WebP image exceeds 2 MB limit.');
}

async function compressImageToWebpDataUrl(file: File): Promise<string> {
  const img = await loadImageFromFile(file);
  const attempts: Array<[number, number]> = [
    [640, 0.82],
    [560, 0.72],
    [480, 0.62],
    [360, 0.5],
    [280, 0.4],
  ];

  for (const [maxDim, quality] of attempts) {
    const { canvas } = renderToCanvas(img, maxDim);
    const webp = canvas.toDataURL('image/webp', quality);
    if (webp.startsWith('data:image/webp;base64,') && webp.length <= MAX_FALLBACK_DATA_URL_LENGTH) {
      return webp;
    }
  }

  throw new Error('Unable to compress image into a WebP data URL under the size limit.');
}

export async function uploadPlatformImage(
  file: File,
  folder: 'elections' | 'candidates',
  entityId: string
): Promise<{ url: string; usedFallback: boolean; format: 'webp' }> {
  if (!ALLOWED_INPUT_TYPES.includes(file.type)) {
    throw new Error('Only WebP, JPEG, PNG, GIF, and AVIF images are permitted.');
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error('Source image must be 5 MB or smaller.');
  }

  const webpBlob = await convertFileToWebpBlob(file);
  const safeName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}.webp`;
  const storageRef = ref(storage, `${folder}/${entityId}/${safeName}`);

  try {
    const uploadPromise = uploadBytes(storageRef, webpBlob, { contentType: 'image/webp' });
    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Storage upload timeout')), 6000)
    );
    await Promise.race([uploadPromise, timeoutPromise]);
    const url = await getDownloadURL(storageRef);
    return { url, usedFallback: false, format: 'webp' };
  } catch {
    // If Firebase Storage bucket is not yet initialized in Firebase Console, store compressed WebP thumbnail safely
    const compressedWebp = await compressImageToWebpDataUrl(file);
    return { url: compressedWebp, usedFallback: true, format: 'webp' };
  }
}
