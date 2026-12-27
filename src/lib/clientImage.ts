// Resize & aggressively compress an uploaded image in the browser so uploads are fast,
// lightweight (~30-140 KB WebP), and never cause lag or bloat PostgreSQL on Cloudflare Workers.
export async function compressImageToDataUrl(
  file: File,
  opts?: {
    maxSize?: number;
    fit?: "contain" | "cover";
    ratio?: "square" | "landscape";
    quality?: number;
    maxBytes?: number;
  }
): Promise<string> {
  const maxSize = opts?.maxSize ?? 900;
  const fit = opts?.fit ?? "contain";
  const ratio = opts?.ratio ?? "square";
  const startQuality = opts?.quality ?? 0.78;
  const maxBytes = opts?.maxBytes ?? 180 * 1024; // Target <= 180 KB binary equivalent

  const bitmap = await createImageBitmap(file);
  try {
    const targetW = maxSize;
    const targetH = ratio === "landscape" ? Math.round(maxSize * 0.75) : maxSize;

    const canvas = document.createElement("canvas");
    if (fit === "cover") {
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas is unavailable in this browser.");
      const scale = Math.max(targetW / bitmap.width, targetH / bitmap.height);
      const drawW = bitmap.width * scale;
      const drawH = bitmap.height * scale;
      ctx.drawImage(bitmap, (targetW - drawW) / 2, (targetH - drawH) / 2, drawW, drawH);
    } else {
      const scale = Math.min(1, targetW / bitmap.width, targetH / bitmap.height);
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas is unavailable in this browser.");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    }

    const encode = (q: number) => {
      const webp = canvas.toDataURL("image/webp", q);
      if (webp.startsWith("data:image/webp")) return webp;
      return canvas.toDataURL("image/jpeg", q);
    };

    const qualities = [startQuality, 0.66, 0.56, 0.46];
    let best = encode(qualities[0]);
    const approxBytes = (url: string) => Math.round((url.length * 3) / 4);

    for (let i = 1; i < qualities.length && approxBytes(best) > maxBytes; i++) {
      best = encode(qualities[i]);
    }
    return best;
  } finally {
    bitmap.close?.();
  }
}
