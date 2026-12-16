"use client";

import { AuthForm } from "../auth-form";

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
    <AuthForm
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      title="Welcome!"
      description="Sign in to continue to Neuron."
      primaryAction={
        <Button type="submit" pending={isSubmitting} className="w-full">
          {isSubmitting ? "Signing in…" : "Log In"}
        </Button>
      }
      footer={
        <>
          Don&apos;t have an account?{" "}
          <Button variant="link-emphasis" render={<Link href="/auth/signup" />}>
            Sign Up
          </Button>
        </>
      }
    >
      <FormInputField
        labelWeight="normal"
        control={control}
        name="email"
        type="email"
        autoComplete="email"
        label="Email"
        placeholder="john.doe@example.com"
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
      {/* Root error */}
      {errors.root?.message && (
        <Alert variant="destructive-soft" role="alert" aria-live="assertive">
          <CircleX />
          <AlertDescription>{errors.root.message}</AlertDescription>
        </Alert>
      )}
    </AuthForm>
  );
}
