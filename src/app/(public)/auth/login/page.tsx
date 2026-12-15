"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CircleX } from "lucide-react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { authClient } from "@/lib/auth/client";
import { getBetterAuthErrorMessage } from "@/lib/auth/extensions/get-better-auth-error";

import { FormFieldController } from "@/components/form/FormField";
import { FormInput, FormInputField } from "@/components/form/FormInput";
import { FormError, FormField, FormLabel } from "@/components/form/FormLayout";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

const LoginSchema = z.object({
  email: z
    .string()
    .nonempty("Please fill out this field.")
    .email("Please enter a valid email address."),
  password: z.string().nonempty("Please fill out this field."),
});
type LoginSchemaType = z.infer<typeof LoginSchema>;

export default function LoginForm() {
  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LoginSchemaType>({
    resolver: zodResolver(LoginSchema),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: {
      email: "",
      password: "",
    },
  });

  const onSubmit = async (data: LoginSchemaType) => {
    const { error } = await authClient.signIn.email({
      email: data.email,
      password: data.password,
    });

    if (error) {
      setError("root", {
        type: "custom",
        message: getBetterAuthErrorMessage(error?.code),
      });
      return;
    }

    toast.success("Signed in successfully.");
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="w-full max-w-lg space-y-8 p-8"
    >
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-normal tracking-tight text-primary sm:text-4xl">
          Welcome!
        </h1>
        <p className="text-sm text-muted-foreground">
          Sign in to continue to Neuron.
        </p>
      </div>

      <div className="space-y-5">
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

        <FormFieldController name="password" control={control}>
          {(field) => (
            <FormField>
              <div className="flex items-center justify-between gap-4">
                <FormLabel weight="normal">Password</FormLabel>
                <Button
                  variant="link-muted"
                  render={<Link href="/auth/forgot-password" />}
                >
                  Forgot password?
                </Button>
              </div>
              <FormInput
                type="password"
                autoComplete="current-password"
                placeholder="•••••••••••••"
                {...field}
              />
              <FormError />
            </FormField>
          )}
        </FormFieldController>
      </div>

      {/* Root error */}
      {errors.root?.message && (
        <Alert variant="destructive-soft" role="alert" aria-live="assertive">
          <CircleX />
          <AlertDescription>{errors.root.message}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-5">
        <Button type="submit" pending={isSubmitting} className="w-full">
          {isSubmitting ? "Signing in…" : "Log In"}
        </Button>
        <p className="text-center text-sm text-secondary-foreground">
          Don&apos;t have an account?{" "}
          <Button variant="link" render={<Link href="/auth/signup" />}>
            Sign Up
          </Button>
        </p>
      </div>
    </form>
  );
}
