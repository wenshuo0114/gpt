const PREFIX = "mgpt.avatar.";
const SIZE = 192;

function key(userId: string) {
  return PREFIX + userId;
}

export function loadLocalAvatar(userId: string, fallback?: string | null): string | null {
  if (typeof localStorage === "undefined") return fallback || null;
  try {
    return localStorage.getItem(key(userId)) || fallback || null;
  } catch {
    return fallback || null;
  }
}

export function saveLocalAvatar(userId: string, dataUrl: string) {
  localStorage.setItem(key(userId), dataUrl);
}

export function clearLocalAvatar(userId: string) {
  try {
    localStorage.removeItem(key(userId));
  } catch {
    /* ignore */
  }
}

export function fileToAvatarDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) {
      reject(new Error("not-image"));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = SIZE;
      canvas.height = SIZE;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error("canvas"));
        return;
      }
      const min = Math.min(img.width, img.height) || 1;
      const sx = (img.width - min) / 2;
      const sy = (img.height - min) / 2;
      ctx.drawImage(img, sx, sy, min, min, 0, 0, SIZE, SIZE);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("load"));
    };
    img.src = url;
  });
}
