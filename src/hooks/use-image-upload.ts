import { useFileUpload } from "@/hooks/use-file-upload";
import { clientApi } from "@/trpc/client";

export function useImageUpload() {
  const { mutateAsync: getPresignedUrl } =
    clientApi.storage.getPresignedUrl.useMutation({
      // Both callers report the upload failure in their own save flow.
      meta: { suppressToast: true },
    });

  const { upload: uploadToStorage } = useFileUpload({
    getPresignedUrl: () => getPresignedUrl({ fileExtension: "webp" }),
  });

  const uploadImage = async (imageUrl: string): Promise<string> => {
    try {
      const blob = await fetch(imageUrl).then((r) => r.blob());
      return await uploadToStorage({
        data: blob,
        contentType: "image/webp",
      });
    } catch (cause) {
      throw new Error("Couldn't upload the image. Try again.", { cause });
    }
  };

  return { uploadImage };
}
