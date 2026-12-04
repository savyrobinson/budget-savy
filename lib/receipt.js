"use client";
// Receipt photos: shrink them, keep them in private storage, show them.
import { supabase } from "./supabaseBrowser";

// Shrinks a photo so it uploads quickly and stays small (about 200–400 KB).
export function shrink(file, max = 1600, quality = 0.75) {
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      const dataUrl = c.toDataURL("image/jpeg", quality);
      c.toBlob((blob) => resolve({ blob, base64: dataUrl.split(",")[1], dataUrl }), "image/jpeg", quality);
    };
    img.onerror = () => reject(new Error("Couldn't read that photo."));
    img.src = url;
  });
}

export async function uploadReceipt(userId, txId, blob) {
  const path = `${userId}/${String(txId).replace(/[^a-zA-Z0-9_-]/g, "")}-${Date.now()}.jpg`;
  const { error } = await supabase.storage.from("receipts").upload(path, blob, { contentType: "image/jpeg", upsert: true });
  if (error) throw new Error(error.message.includes("Bucket") ? "Receipt storage isn't set up. Run supabase/updates/007-splits-receipts-rules.sql." : error.message);
  return path;
}

export async function receiptUrl(path) {
  const { data } = await supabase.storage.from("receipts").createSignedUrl(path, 3600);
  return data?.signedUrl || null;
}
