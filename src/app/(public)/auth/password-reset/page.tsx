"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CircleX, CheckCircle2, ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryState, parseAsString } from "nuqs";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { authClient } from "@/lib/auth/client";
import { getBetterAuthErrorMessage } from "@/lib/auth/extensions/get-better-auth-error";

import { FormInputField } from "@/components/form/FormInput";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

const PasswordResetSchema = z
  .object({
    password: z
      .string()
      .nonempty("Please fill out this field.")
      .min(8, "Password must be at least 8 characters long."),
    confirmPassword: z.string().nonempty("Please fill out this field."),
  })
  .superRefine((val, ctx) => {
    if (val.password !== val.confirmPassword) {
      ctx.addIssue({
        code: "custom",
        path: ["confirmPassword"],
        message: "Passwords don't match.",
      });
    }
  });

type PasswordResetSchemaType = z.infer<typeof PasswordResetSchema>;

export default function PasswordResetForm() {
  const router = useRouter();
  const [token] = useQueryState("token", parseAsString);
  const [errorParam] = useQueryState("error", parseAsString);

  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<PasswordResetSchemaType>({
    resolver: zodResolver(PasswordResetSchema),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: {
      password: "",
      confirmPassword: "",
    },
  });

  const tokenError =
    errorParam || !token || errors.root?.type === "reset-link"
      ? "This reset link is invalid or has expired."
      : null;

  const onSubmit = async (data: PasswordResetSchemaType) => {
    const { error } = await authClient.resetPassword({
      token: token ?? undefined,
      newPassword: data.password,
    });

    if (error) {
      setError("root", {
        type:
          error.code === "INVALID_TOKEN" || error.code === "TOKEN_EXPIRED"
            ? "reset-link"
            : "custom",
        message: getBetterAuthErrorMessage(error.code),
      });
      return;
    }

    setSuccessMessage("Password successfully reset!");
    setTimeout(() => router.replace("/auth/login"), 3000);
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="w-full max-w-lg space-y-8 p-8"
    >
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-normal tracking-tight text-primary sm:text-4xl">
          {tokenError ? "Reset link unavailable" : "Set your new password"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {tokenError
            ? "Request a new link to reset your password."
            : "Choose a secure password for your account."}
        </p>
      </div>

      {/* Token error from query param */}
      {tokenError && (
        <Alert variant="destructive-soft" role="alert" aria-live="assertive">
          <CircleX />
          <AlertDescription>{tokenError}</AlertDescription>
        </Alert>
      )}

      {/* Root error from submit */}
      {errors.root?.message && !tokenError && (
        <Alert variant="destructive-soft" role="alert" aria-live="assertive">
          <CircleX />
          <AlertDescription>{errors.root.message}</AlertDescription>
        </Alert>
      )}

      {/* Success */}
      {successMessage && (
        <Alert variant="success" role="status" aria-live="polite">
          <CheckCircle2 className="h-4 w-4" />
          <AlertTitle>Success</AlertTitle>
          <AlertDescription>{successMessage}</AlertDescription>
        </Alert>
      )}

      {tokenError ? (
        <Button
          className="w-full"
          render={<Link href="/auth/forgot-password" />}
        >
          Request a new reset link
        </Button>
      ) : (
        <>
          <div className="space-y-5">
            <FormInputField
              labelWeight="normal"
              control={control}
              type="password"
              name="password"
              label="Create password (at least 8 characters)"
              autoComplete="new-password"
              placeholder="•••••••••••••"
              disabled={!!successMessage}
              className="gap-1"
            />

            <FormInputField
              labelWeight="normal"
              control={control}
              type="password"
              name="confirmPassword"
              label="Confirm password"
              autoComplete="new-password"
              placeholder="•••••••••••••"
              disabled={!!successMessage}
              className="gap-1"
            />
          </div>

          <div className="space-y-5">
            <Button
              type="submit"
              disabled={!!successMessage}
              pending={isSubmitting}
              className="w-full"
            >
              {isSubmitting ? "Resetting…" : "Reset Password"}
            </Button>
          </div>
        </>
      )}
      <p className="text-center text-sm text-secondary-foreground">
        <Button variant="link" render={<Link href="/auth/login" />}>
          <ChevronLeft />
          Back to login
        </Button>
      </p>
    </form>
  );
}
