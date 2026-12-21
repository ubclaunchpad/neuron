import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { authClient } from "@/lib/auth/client";
import { getBetterAuthErrorMessage } from "@/lib/auth/extensions/get-better-auth-error";
import { useImageUpload } from "@/hooks/use-image-upload";
import type { GeneralProfileSchemaType } from "../schema";
import type { Session } from "@/lib/auth";
import { getUserFacingErrorMessage } from "@/trpc/error-message";

type GeneralProfileFormApi = {
  setValue: (
    name: "email",
    value: string,
    options?: {
      shouldDirty?: boolean;
      shouldTouch?: boolean;
      shouldValidate?: boolean;
    },
  ) => void;
};

type SubmitResult = {
  didRequestEmailChange: boolean;
  currentSessionEmail?: string;
  requestedEmail?: string;
};

function getRequestedEmail(data: GeneralProfileSchemaType): string {
  return data.email.trim();
}

function getCurrentSessionEmail(session: Session | null): string {
  return session?.user?.email?.trim() ?? "";
}

function getImageKeyFromValue(image: string | null | undefined): string | null {
  if (!image) return null;
  const parts = image.split("/");
  return parts[parts.length - 1] ?? image;
}

async function requestEmailChangeIfNeeded({
  requestedEmail,
  currentSessionEmail,
}: {
  requestedEmail: string;
  currentSessionEmail: string;
}): Promise<boolean> {
  if (!requestedEmail || !currentSessionEmail) return false;
  if (requestedEmail === currentSessionEmail) return false;

  const changeEmailResult = await authClient.changeEmail({
    newEmail: requestedEmail,
    callbackURL: window.location.origin,
  });

  if (!changeEmailResult) {
    throw new Error("The email change couldn't be started. Try again.");
  }
  if (changeEmailResult.error) {
    throw new Error(getBetterAuthErrorMessage(changeEmailResult.error.code));
  }
  return true;
}

export function useGeneralProfileSubmit() {
  const { data: session, refetch: refetchSession } = authClient.useSession();
  const { uploadImage } = useImageUpload();

  const mutation = useMutation({
    // onError below shows the toast; skip the global one.
    meta: { suppressToast: true },
    mutationFn: async (data: GeneralProfileSchemaType) => {
      const requestedEmail = getRequestedEmail(data);
      const currentSessionEmail = getCurrentSessionEmail(session);
      let imageKey = getImageKeyFromValue(data.image);

      if (data.image?.startsWith("blob:")) {
        // New image selected - upload it
        imageKey = await uploadImage(data.image);
      }

      const updateResult = await authClient.updateUser({
        name: data.firstName,
        lastName: data.lastName,
        image: imageKey,
      });

      if (!updateResult) {
        throw new Error("Couldn't save your profile. Try again.");
      }

      if (updateResult.error) {
        throw new Error(getBetterAuthErrorMessage(updateResult.error.code));
      }

      let emailChangeErrorMessage: string | null = null;
      let didRequestEmailChange = false;
      try {
        didRequestEmailChange = await requestEmailChangeIfNeeded({
          requestedEmail,
          currentSessionEmail,
        });
      } catch (error) {
        emailChangeErrorMessage =
          error instanceof Error
            ? error.message
            : "The email change couldn't be started. Try again.";
      }
      await refetchSession();
      if (emailChangeErrorMessage) {
        toast.warning("Profile saved, but your email wasn't changed.", {
          description: emailChangeErrorMessage,
        });
        return { didRequestEmailChange: false };
      }

      if (didRequestEmailChange) {
        // Long-lived: the user needs this to know where to look for the link.
        toast.success("Profile saved. Confirm your email change.", {
          description: `We sent a link to your current email. Once you confirm, we'll send a verification link to ${requestedEmail}.`,
          duration: 30000,
          dismissible: true,
        });
      } else {
        toast.success("Profile saved.");
      }

      return {
        didRequestEmailChange,
        currentSessionEmail,
        requestedEmail,
      } satisfies SubmitResult;
    },
    onError: (error: Error) => {
      toast.error(getUserFacingErrorMessage(error));
    },
  });

  const [pendingEmailChange, setPendingEmailChange] = useState<string | null>(
    null,
  );

  const currentSessionEmail = session?.user?.email?.trim();
  if (pendingEmailChange && pendingEmailChange === currentSessionEmail) {
    setPendingEmailChange(null);
  }

  return {
    onSubmit: async (
      data: GeneralProfileSchemaType,
      form: GeneralProfileFormApi,
    ) => {
      const result = await mutation.mutateAsync(data);
      if (!result?.didRequestEmailChange) return;
      setPendingEmailChange(result.requestedEmail ?? getRequestedEmail(data));

      const currentSessionEmail = result.currentSessionEmail;
      if (!currentSessionEmail) return;

      form.setValue("email", currentSessionEmail, {
        shouldDirty: false,
        shouldTouch: false,
        shouldValidate: true,
      });
    },
    isPending: mutation.isPending,
    pendingEmailChange,
  };
}
