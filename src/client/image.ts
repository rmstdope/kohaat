import { MAX_IMAGE_SIDE_PX } from "../shared/quiz";
import { api, noticeStatus } from "./api";

/**
 * Scales an image file down so its longest side fits the limit and encodes it
 * as JPEG. Phone photos shrink from several megabytes to a few hundred kilobytes.
 */
export async function scaleToJpeg(file: Blob): Promise<Blob> {
  // "from-image" applies the EXIF rotation, so portrait photos stay upright.
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, MAX_IMAGE_SIDE_PX / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No 2D canvas context");
    // JPEG has no transparency; without this, transparent areas turn black.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("JPEG encoding failed"))), "image/jpeg", 0.85);
    });
  } finally {
    bitmap.close();
  }
}

/** Scales and uploads an image; returns its id. */
export async function uploadImage(file: Blob): Promise<string> {
  const jpeg = await scaleToJpeg(file);
  const response = await fetch("/api/images", { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: jpeg });
  noticeStatus(response.status);
  if (!response.ok) throw new Error(`Upload failed with status ${response.status}`);
  return ((await response.json()) as { imageId: string }).imageId;
}

export const imageUrl = (imageId: string) => `/api/images/${imageId}`;

/** Saves JSON fetched from the API as a file download. */
export async function downloadJson(path: string, fileName: string): Promise<void> {
  const data = await api<unknown>("GET", path);
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}
