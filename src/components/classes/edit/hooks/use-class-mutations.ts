import { clientApi } from "@/trpc/client";

export function useClassMutations() {
  // The editor distinguishes a failed save from a saved draft that failed to publish.
  const options = {
    meta: { suppressToast: true },
  };
  const { mutateAsync: createClass } =
    clientApi.class.create.useMutation(options);
  const { mutateAsync: updateClass } =
    clientApi.class.update.useMutation(options);
  const { mutateAsync: publishClass } =
    clientApi.class.publish.useMutation(options);

  const { mutateAsync: previewClass } =
    clientApi.class.preview.useMutation(options);
  return { previewClass, createClass, updateClass, publishClass };
}
