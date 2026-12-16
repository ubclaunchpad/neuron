"use client";

import { AuthForm } from "../auth-form";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryState, parseAsString } from "nuqs";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CircleX, CheckCircle2 } from "lucide-react";

import { FormInputField } from "@/components/form/FormInput";
import { Spinner } from "@/components/ui/spinner";
import { authClient } from "@/lib/auth/client";
import { getBetterAuthErrorMessage } from "@/lib/auth/extensions/get-better-auth-error";

const SignupSchema = z
  .object({
    firstName: z.string().nonempty("Please fill out this field."),
    lastName: z.string().nonempty("Please fill out this field."),
    email: z
      .email("Please enter a valid email address.")
      .nonempty("Please fill out this field."),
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

type SignupSchemaType = z.infer<typeof SignupSchema>;

export default function SignupForm() {
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const router = useRouter();
  const [invitationId] = useQueryState("invitationId", parseAsString);
  const isInviteFlow =
    !!invitationId && z.string().uuid().safeParse(invitationId).success;

  const {
    data: invitation,
    isLoading: isLoadingInvitation,
    isError: isFailedToLoadInvite,
  } = useQuery({
    queryKey: ["app-invitation", invitationId],
    queryFn: async () => {
      const { data, error } = await authClient.getAppInvitation({
        query: { id: invitationId! },
      });
      if (error || !data) {
        throw new Error(
          "This invitation is invalid or expired. Please request a new invitation.",
        );
      }
      return data;
    },
    enabled: isInviteFlow,
    retry: false,
    meta: { suppressToast: true },
  });

  const {
    handleSubmit,
    setError,
    setValue,
    control,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(SignupSchema),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: {
      firstName: "",
      lastName: "",
      email: "",
      password: "",
      confirmPassword: "",
    },
  });

  useEffect(() => {
    if (invitation?.email) {
      setValue("email", invitation.email, { shouldValidate: true });
    }
  }, [invitation, setValue]);

  const { mutateAsync: acceptInviteMutation, isPending: isAcceptingInvite } =
    useMutation({
      mutationFn: async (payload: {
        invitationId: string;
        name: string;
        password: string;
        lastName: string;
      }) => {
        // @better-auth-extended/app-invite@0.2.2 ships .d.ts files that reference
        // a removed better-auth export, so the plugin's client API resolves to
        // `any`. Remove these disables once the plugin's types are fixed upstream.
        /* eslint-disable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access */
        const { error } = await authClient.acceptInvitation({
          invitationId: payload.invitationId,
          name: payload.name,
          password: payload.password,
          additionalFields: {
            lastName: payload.lastName,
          },
        });

        if (error) {
          throw new Error(getBetterAuthErrorMessage(error?.code));
        }
        /* eslint-enable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access */
      },
      onSuccess: () => {
        setSuccessMessage(
          "Your invitation has been accepted. You can now log in with your new account.",
        );
      },
      onError: (error) => {
        setError("root", {
          type: "custom",
          message: error.message,
        });
      },
    });

  const { mutateAsync: signUpMutation, isPending: isSigningUp } = useMutation({
    mutationFn: async (payload: {
      name: string;
      lastName: string;
      email: string;
      password: string;
    }) => {
      const { error } = await authClient.signUp.email({
        name: payload.name,
        lastName: payload.lastName,
        email: payload.email,
        password: payload.password,
      });

      if (error) {
        throw new Error(getBetterAuthErrorMessage(error?.code));
      }
    },
    onSuccess: () => {
      setSuccessMessage(
        "Your account has been successfully created! Please check your email to verify your account.",
      );
    },
    onError: (error) => {
      setError("root", {
        type: "custom",
        message: error.message,
      });
    },
  });

  const isCreatingAccount = isAcceptingInvite || isSigningUp;

  const onSubmit = async (data: SignupSchemaType) => {
    if (isInviteFlow) {
      await acceptInviteMutation({
        invitationId: invitationId,
        name: data.firstName,
        lastName: data.lastName,
        password: data.password,
      });
    } else {
      await signUpMutation({
        name: data.firstName,
        lastName: data.lastName,
        email: data.email,
        password: data.password,
      });
    }

    // Redirect to login page after 5 seconds on success
    setTimeout(() => router.replace("/auth/login"), 5000);
  };

  return (
    <AuthForm
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      title="Welcome!"
      description="Create your account to get started with Neuron."
      primaryAction={
        <Button
          type="submit"
          pending={isCreatingAccount}
          disabled={
            isInviteFlow && (isLoadingInvitation || isFailedToLoadInvite)
          }
          className="w-full"
        >
          {isInviteFlow ? "Accept Invitation" : "Create an Account"}
        </Button>
      }
      footer={
        <>
          Already have an account?{" "}
          <Button variant="link-emphasis" render={<Link href="/auth/login" />}>
            Log In
          </Button>
        </>
      }
    >
      {" "}
      {/* Root error */}
      {errors.root?.message && (
        <Alert variant="destructive-soft" role="alert" aria-live="assertive">
          <CircleX />
          <AlertDescription>{errors.root.message}</AlertDescription>
        </Alert>
      )}
      {/* Success Message */}
      {successMessage && (
        <Alert variant="success" role="status" aria-live="polite">
          <CheckCircle2 className="h-4 w-4" />
          <AlertTitle>Success</AlertTitle>
          <AlertDescription>{successMessage}</AlertDescription>
        </Alert>
      )}
      {isLoadingInvitation && (
        <Alert role="status" aria-live="polite">
          <Spinner />
          <AlertTitle>Loading invitation...</AlertTitle>
          <AlertDescription>
            Verifying your invitation details.
          </AlertDescription>
        </Alert>
      )}
      {!!invitationId && !isInviteFlow && (
        <Alert variant="destructive-soft" role="alert" aria-live="assertive">
          <CircleX />
          <AlertDescription>The invitation link is invalid.</AlertDescription>
        </Alert>
      )}
      {isInviteFlow && !!invitation && (
        <Alert role="status" aria-live="polite">
          <CheckCircle2 />
          <AlertTitle>Invitation found</AlertTitle>
          <AlertDescription>
            Complete the form to accept your invitation.
          </AlertDescription>
        </Alert>
      )}
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 sm:gap-4">
        <FormInputField
          labelWeight="normal"
          control={control}
          name="firstName"
          placeholder="John"
          label="First name"
        />

        <FormInputField
          labelWeight="normal"
          control={control}
          name="lastName"
          placeholder="Doe"
          label="Last name"
        />
      </div>
      <FormInputField
        labelWeight="normal"
        control={control}
        type="email"
        name="email"
        placeholder="john.doe@example.com"
        label="Email"
        readOnly={isInviteFlow}
      />
      <FormInputField
        labelWeight="normal"
        control={control}
        type="password"
        name="password"
        autoComplete="new-password"
        placeholder="•••••••••••••"
        label="Create password (at least 8 characters)"
      />
      <FormInputField
        labelWeight="normal"
        control={control}
        type="password"
        name="confirmPassword"
        autoComplete="new-password"
        placeholder="•••••••••••••"
        label="Confirm password"
      />
    </AuthForm>
  );
}
