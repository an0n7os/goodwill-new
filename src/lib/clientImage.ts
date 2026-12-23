// Resize & compress an uploaded image in the browser so it uploads fast
// and stores cleanly in PostgreSQL on serverless hosts like Cloudflare Workers.
export async function compressImageToDataUrl(
  file: File,
  opts?: { maxSize?: number; fit?: "contain" | "cover"; ratio?: "square" | "landscape"; quality?: number }
): Promise<string> {
  const maxSize = opts?.maxSize ?? 1000;
  const fit = opts?.fit ?? "contain";
  const ratio = opts?.ratio ?? "square";
  const quality = opts?.quality ?? 0.82;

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

    const webp = canvas.toDataURL("image/webp", quality);
    if (webp.startsWith("data:image/webp")) return webp;
    return canvas.toDataURL("image/jpeg", quality);
  } finally {
    bitmap.close?.();
  }
}
