import { ui } from "@/lib/ui";

/** A photo made small enough to send: at most 1600 px, JPEG. */
export async function shrinkPhoto(file: File): Promise<{ mime: string; data: string }> {
  const img = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => { throw new Error(ui("Bu şəkil açılmadı. JPEG və ya PNG seçin.")); });
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * k);
  canvas.height = Math.round(img.height * k);
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(img, 0, 0, canvas.width, canvas.height);
  img.close();
  return { mime: "image/jpeg", data: canvas.toDataURL("image/jpeg", 0.82).split(",")[1] };
}
