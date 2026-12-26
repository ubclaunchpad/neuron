import { clientApi } from "@/trpc/client";

export function useImageUpload() {
  const { mutateAsync: getPresignedUrl } =
    clientApi.storage.getPresignedUrl.useMutation({
      // Both callers report the upload failure in their own save flow.
      meta: { suppressToast: true },
    });

  /** Uploads the WebP behind an object URL and returns its storage key. */
  const uploadImage = async (imageUrl: string): Promise<string> => {
    try {
      const body = await fetch(imageUrl).then((r) => r.blob());
      const { url, key } = await getPresignedUrl({ fileExtension: "webp" });
      const response = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "image/webp" },
        body,
      });
      if (!response.ok) {
        throw new Error(`Upload failed with status ${response.status}`);
      }
      return key;
    } catch (cause) {
      throw new Error("Couldn't upload the image. Try again.", { cause });
    }
  };

  return { uploadImage };
}
