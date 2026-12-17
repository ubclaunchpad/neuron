import { clientApi } from "@/trpc/client";
import { useRefreshClassQueries } from "../../use-refresh-class-queries";

export function useClassMutations() {
  // The editor distinguishes a failed save from a saved draft that failed to publish.
  const options = {
    onSuccess: useRefreshClassQueries(),
    meta: { suppressToast: true },
  };
  const { mutateAsync: createClass } =
    clientApi.class.create.useMutation(options);
  const { mutateAsync: updateClass } =
    clientApi.class.update.useMutation(options);
  const { mutateAsync: publishClass } =
    clientApi.class.publish.useMutation(options);

  return { createClass, updateClass, publishClass };
}
