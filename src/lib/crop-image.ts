const SIZE = 512;

/**
 * Center-crops an image to a square WebP and returns its object URL. Runs
 * entirely in the browser. The caller revokes the URL.
 */
export async function cropImageToSquare(file: File): Promise<string> {
  const img = new Image();
  const src = URL.createObjectURL(file);

  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Failed to load image"));
      img.src = src;
    });

    const canvas = document.createElement("canvas");
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Failed to get 2D context");
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    const cropSize = Math.min(img.width, img.height);
    const sourceX = (img.width - cropSize) / 2;
    const sourceY = (img.height - cropSize) / 2;
    ctx.drawImage(img, sourceX, sourceY, cropSize, cropSize, 0, 0, SIZE, SIZE);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) =>
          result
            ? resolve(result)
            : reject(new Error("Failed to create image blob")),
        "image/webp",
        0.8,
      );
    });

    return URL.createObjectURL(blob);
  } finally {
    URL.revokeObjectURL(src);
  }
}
