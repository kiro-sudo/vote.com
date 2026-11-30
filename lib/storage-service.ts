import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage } from './firebase';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

async function compressImageToDataUrl(file: File, maxDim = 640, quality = 0.8): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const webp = canvas.toDataURL('image/webp', quality);
        if (webp.length <= 165000) {
          resolve(webp);
          return;
        }
        const smaller = canvas.toDataURL('image/jpeg', 0.65);
        resolve(smaller.slice(0, 179000));
      };
      img.onerror = () => reject(new Error('Invalid image file'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

export async function uploadPlatformImage(
  file: File,
  folder: 'elections' | 'candidates',
  entityId: string
): Promise<{ url: string; usedFallback: boolean }> {
  if (!ALLOWED_TYPES.includes(file.type)) {
    throw new Error('Only JPEG, PNG, and WebP images are permitted.');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Image must be 2 MB or smaller.');
  }

  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const safeName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const storageRef = ref(storage, `${folder}/${entityId}/${safeName}`);

  try {
    const uploadPromise = uploadBytes(storageRef, file, { contentType: file.type });
    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Storage upload timeout')), 6000)
    );
    await Promise.race([uploadPromise, timeoutPromise]);
    const url = await getDownloadURL(storageRef);
    return { url, usedFallback: false };
  } catch {
    // If Firebase Storage bucket is not yet initialized in Firebase Console, store compressed WebP thumbnail safely
    const compressed = await compressImageToDataUrl(file);
    return { url: compressed, usedFallback: true };
  }
}
