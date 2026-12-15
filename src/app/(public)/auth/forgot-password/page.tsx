"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { FormInputField } from "@/components/form/FormInput";
import { Button } from "@/components/ui/button";
import useCountdown from "@/hooks/use-countdown";
import { authClient } from "@/lib/auth/client";

const ForgotPasswordSchema = z.object({
  email: z
    .string()
    .nonempty("Please fill out this field.")
    .email("Please enter a valid email address."),
});

type ForgotPasswordSchemaType = z.infer<typeof ForgotPasswordSchema>;

export default function ForgotPasswordForm() {
  const cooldown = useCountdown({ minutes: 1 });

  const {
    control,
    handleSubmit,
    getValues,
    formState: { isSubmitSuccessful, isSubmitting },
  } = useForm<ForgotPasswordSchemaType>({
    resolver: zodResolver(ForgotPasswordSchema),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: {
      email: "",
    },
  });

  const onSubmit = async (data: ForgotPasswordSchemaType) => {
    // Ignore error to prevent user enumeration
    await authClient.requestPasswordReset({
      email: data.email,
      redirectTo: "/auth/password-reset",
    });

    // Restart cooldown
    cooldown.reset();
    cooldown.start();
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="w-full max-w-lg space-y-8 p-8"
    >
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-normal tracking-tight text-primary sm:text-4xl">
          {isSubmitSuccessful ? "Check your email" : "Reset your password"}
        </h1>
        {!isSubmitSuccessful && (
          <p className="text-sm text-muted-foreground">
            Enter your email address and we&apos;ll send you reset instructions.
          </p>
        )}
      </div>

      <div className="space-y-5">
        {!isSubmitSuccessful ? (
          <FormInputField
            labelWeight="normal"
            control={control}
            name="email"
            type="email"
            autoComplete="email"
            label="Email"
            placeholder="john.doe@example.com"
            className="gap-1"
          />
        ) : (
          <p
            aria-live="polite"
            className="text-sm leading-relaxed text-foreground"
          >
            If an account exists for{" "}
            <span className="font-medium">{getValues("email")}</span>, you’ll
            receive password reset instructions.
            <br />
            Didn’t receive the email? Check your spam folder or click below to
            resend instructions.
          </p>
        )}
      </div>

      <div className="space-y-5">
        <Button
          type="submit"
          disabled={cooldown.isActive}
          pending={isSubmitting}
          className="w-full"
        >
          {isSubmitting
            ? "Sending…"
            : cooldown.isActive
              ? `Resend in ${cooldown.formatted}`
              : isSubmitSuccessful
                ? "Resend Instructions"
                : "Send Instructions"}
        </Button>

        <p className="text-center text-sm text-secondary-foreground">
          <Button variant="link" render={<Link prefetch href="/auth/login" />}>
            <ChevronLeft />
            Back to login
          </Button>
        </p>
      </div>
    </form>
  );
}
