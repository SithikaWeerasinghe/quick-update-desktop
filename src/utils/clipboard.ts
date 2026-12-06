import { MAX_DECODED_IMAGE_BYTES } from './screenshot-export';

export const findImageInClipboard = (data: DataTransfer | null): File | null => {
  if (!data) return null;

  for (const item of Array.from(data.items)) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) return file;
    }
  }

  return null;
};

export const readFileAsDataUrl = (file: File): Promise<string> => {
  if (file.size > MAX_DECODED_IMAGE_BYTES) {
    return Promise.reject(new Error('The pasted image exceeds the clipboard size limit.'));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
};
