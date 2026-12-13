const DB_NAME = 'visualstage_costume_photos';
const DB_VERSION = 1;
const STORE_NAME = 'photos';
const FALLBACK_PREFIX = 'vs_costume_photo_';
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
const TARGET_SIZE = 512;

function openPhotoDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open photo store'));
  });
}

export async function processCostumePhotoFile(file: File): Promise<string> {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new Error('Please upload a PNG, JPG, or WebP image file.');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Image is larger than 12 MB. Please choose a smaller photo.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
    image.src = rawDataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = TARGET_SIZE;
  canvas.height = TARGET_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas unavailable for image processing.');
  }

  // Center-crop square portrait frame so 3D face & badge UVs stay distortion-free
  const minSide = Math.min(img.naturalWidth || TARGET_SIZE, img.naturalHeight || TARGET_SIZE);
  const sx = Math.max(0, ((img.naturalWidth || TARGET_SIZE) - minSide) / 2);
  const sy = Math.max(0, ((img.naturalHeight || TARGET_SIZE) - minSide) / 2);

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, TARGET_SIZE, TARGET_SIZE);
  ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, TARGET_SIZE, TARGET_SIZE);

  return canvas.toDataURL('image/jpeg', 0.88);
}

export async function saveCostumePhotoDataUrl(photoRefId: string, dataUrl: string): Promise<void> {
  if (!photoRefId || !dataUrl.startsWith('data:image/')) return;
  try {
    const db = await openPhotoDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(dataUrl, photoRefId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
    });
    db.close();
  } catch {
    try {
      localStorage.setItem(`${FALLBACK_PREFIX}${photoRefId}`, dataUrl);
    } catch {
      // Storage quota full
    }
  }
}

export async function loadCostumePhoto(photoRefId: string): Promise<string | null> {
  if (!photoRefId) return null;
  try {
    const db = await openPhotoDb();
    const result = await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(photoRefId);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB read failed'));
    });
    db.close();
    if (result) return result;
  } catch {
    // Fallback below
  }
  try {
    return localStorage.getItem(`${FALLBACK_PREFIX}${photoRefId}`);
  } catch {
    return null;
  }
}

export async function loadCostumePhotoMap(refIds: string[]): Promise<Record<string, string>> {
  const uniqueIds = Array.from(new Set(refIds.filter(Boolean)));
  const entries = await Promise.all(
    uniqueIds.map(async (id) => {
      const dataUrl = await loadCostumePhoto(id);
      return [id, dataUrl] as const;
    })
  );
  const map: Record<string, string> = {};
  for (const [id, dataUrl] of entries) {
    if (dataUrl) map[id] = dataUrl;
  }
  return map;
}

export async function deleteCostumePhoto(photoRefId: string): Promise<void> {
  if (!photoRefId) return;
  try {
    const db = await openPhotoDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(photoRefId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // Ignore
  }
  try {
    localStorage.removeItem(`${FALLBACK_PREFIX}${photoRefId}`);
  } catch {
    // Ignore
  }
}
