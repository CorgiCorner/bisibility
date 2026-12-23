"use client";

import {
  disabledOAuthProviders,
  type EnabledOAuthProviders,
  LoginEmailStep,
  type OAuthProvider,
} from "@/components/auth/LoginEmailStep";
import { OtpStep } from "@/components/auth/OtpStep";
import { useSharedErrorMessages } from "@/components/i18n/useSharedErrorMessages";
import { track } from "@/lib/analytics/client";
import { authClient } from "@/lib/auth/client";
import { emptyOtpDigits, type LoginFormValues, loginSchema } from "@/lib/auth/login-schema";
import { resendSignInOtp } from "@/lib/auth/otp-resend";
import type { RequestLoginCodeResult } from "@/lib/auth/request-login-code";
import { requestLoginCode } from "@/lib/auth/request-login-code";
import { loginErrorReturnTo, mergeReturnToHash } from "@/lib/auth/return-to";
import { signInRedirectUrl } from "@/lib/auth/sign-in-redirect";
import type { SignInCapacity, SignInCapacityMiss } from "@/lib/auth/signin-capacity-types";
import type { LegalConsentLinks } from "@/lib/deployment/legal";
import { useZodForm } from "@/lib/forms/use-zod-form";
import { presentWaitlistFailure } from "@/lib/ui/action-error";
import { useHumanVerification } from "@/lib/verification/human-verification-client";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import {
  authErrorMessage,
  classifyOtpRequestFailure,
  isSessionCreationBlocked,
  resendOtpErrorMessage,
} from "./login-errors";
import { useAuthErrorMessages } from "./use-auth-error-messages";

type LoginStep = "email" | "otp";
type AuthStatus = "idle" | "verifying" | "error";

const resendCooldownSeconds = 60;

type LoginFormProps = {
  capacity?: SignInCapacity | null;
  capacityMiss?: SignInCapacityMiss;
  dataResidencyMessage: string;
  devOtpCode?: string | null;
  demoEmail?: string | null;
  emailSignInUnavailable?: boolean;
  enabledProviders?: EnabledOAuthProviders;
  humanVerificationRequired?: boolean;
  initialErrorCode?: string | null;
  legalConsentLinks: LegalConsentLinks | null;
  returnTo?: string;
};

export function LoginForm({
  capacity = null,
  capacityMiss: initialCapacityMiss = null,
  dataResidencyMessage,
  devOtpCode = null,
  demoEmail = null,
  emailSignInUnavailable = false,
  enabledProviders = disabledOAuthProviders,
  humanVerificationRequired = false,
  initialErrorCode = null,
  legalConsentLinks,
  returnTo,
}: Readonly<LoginFormProps>) {
  const t = useTranslations("auth");
  const sharedErrors = useSharedErrorMessages();
  const errorMessages = useAuthErrorMessages();
  const verification = useHumanVerification();
  const [emailStepKey, setEmailStepKey] = useState(0);
  const [step, setStep] = useState<LoginStep>("email");
  const [authStatus, setAuthStatus] = useState<AuthStatus>("idle");
  const [socialProvider, setSocialProvider] = useState<OAuthProvider | null>(null);
  const [authAttempts, setAuthAttempts] = useState(0);
  const [cooldownRemaining, setCooldownRemaining] = useState(0);
  const [resentCode, setResentCode] = useState(false);
  const [formError, setFormError] = useState<string | null>(() =>
    initialErrorCode ? authErrorMessage({ code: initialErrorCode }, errorMessages) : null,
  );
  const [capacityMiss, setCapacityMiss] = useState<SignInCapacityMiss>(initialCapacityMiss);
  const cooldownTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const mounted = useRef(true);
  const trackedInitialError = useRef(false);
  useEffect(() => {
    mounted.current = true;
    if (initialErrorCode && !trackedInitialError.current) {
      trackedInitialError.current = true;
      track("login_failed", { method: "google", reason: "oauth_error" });
    }
    return () => {
      mounted.current = false;
      if (cooldownTimer.current) clearInterval(cooldownTimer.current);
      cooldownTimer.current = null;
    };
  }, [initialErrorCode]);
  const form = useZodForm<LoginFormValues>(loginSchema, {
    defaultValues: { email: demoEmail ?? "", otp: emptyOtpDigits(), verificationToken: undefined },
    mode: "onSubmit",
  });
  const { errors, isSubmitting } = form.formState;
  const isOtpStep = step === "otp";

  function clearCooldown() {
    if (cooldownTimer.current) clearInterval(cooldownTimer.current);
    cooldownTimer.current = null;
    setCooldownRemaining(0);
  }
  function startCooldown(seconds = resendCooldownSeconds) {
    clearCooldown();
    setCooldownRemaining(seconds);
    cooldownTimer.current = setInterval(() => {
      setCooldownRemaining((c) => {
        if (c > 1) return c - 1;
        clearCooldown();
        return 0;
      });
    }, 1000);
  }

  function resetOtpState() {
    setAuthStatus("idle");
    setAuthAttempts(0);
    setFormError(null);
    form.clearErrors("otp");
    form.setValue("otp", emptyOtpDigits(), { shouldDirty: true, shouldValidate: false });
  }

  function handleOtpFailure(error: unknown) {
    const blocked = isSessionCreationBlocked(error);
    track("login_failed", { method: "otp", reason: blocked ? "blocked" : "invalid_code" });
    setFormError(blocked ? authErrorMessage(error, errorMessages) : null);
    setAuthStatus(blocked ? "idle" : "error");
    if (blocked) return;
    setAuthAttempts((attempts) => attempts + 1);
    form.clearErrors("otp");
    form.setValue("otp", emptyOtpDigits(), { shouldDirty: true, shouldValidate: false });
    form.setFocus("otp");
  }

  function clearOtpErrorOnDigit() {
    if (authStatus !== "error") return;
    setAuthStatus("idle");
    setFormError(null);
    form.clearErrors("otp");
  }

  async function requestCode(values: LoginFormValues) {
    setFormError(null);
    track("login_started", { method: "otp" });
    const result = await requestLoginCode({
      email: values.email,
      verificationToken: humanVerificationRequired ? (verification.token ?? undefined) : undefined,
    }).catch((): RequestLoginCodeResult => ({ code: "delivery_failed", ok: false }));
    if (!mounted.current) return;
    verification.reset();

    if (result.ok) {
      resetOtpState();
      setResentCode(false);
      setStep("otp");
      startCooldown();
      return;
    }
    const failure = classifyOtpRequestFailure(result.code, {
      deliveryFailed: t("login.status.codeSendFailed"),
      emailUnavailable: t("emailUnavailable.description"),
      rateLimited: presentWaitlistFailure("rate_limited", sharedErrors),
      verificationFailed: presentWaitlistFailure("verification_failed", sharedErrors),
    });
    track("login_failed", { method: "otp", reason: failure.reason });
    if (failure.capacityMiss) setCapacityMiss(failure.capacityMiss);
    if (failure.formError) setFormError(failure.formError);
    setEmailStepKey((key) => key + 1);
  }

  async function signInWithProvider(provider: OAuthProvider) {
    if (socialProvider) return;

    if (!enabledProviders[provider]) {
      setFormError(t("login.status.methodUnavailable"));
      return;
    }

    track("login_started", { method: provider });
    setSocialProvider(provider);
    setFormError(null);

    try {
      const destination = mergeReturnToHash(returnTo, window.location.hash);
      const response = await authClient.signIn.social({
        provider,
        callbackURL: destination,
        errorCallbackURL: loginErrorReturnTo(destination),
      });
      if (!mounted.current) return;

      if (response.error) {
        track("login_failed", { method: provider, reason: "oauth_error" });
        setFormError(authErrorMessage(response.error, errorMessages));
      }
    } catch (error) {
      track("login_failed", { method: provider, reason: "oauth_error" });
      if (mounted.current) setFormError(authErrorMessage(error, errorMessages));
    } finally {
      if (mounted.current) setSocialProvider(null);
    }
  }

  async function verifyCode(values: LoginFormValues) {
    setFormError(null);
    const parsed = loginSchema.safeParse(values);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === "email" || field === "otp") form.setError(field, { message: issue.message });
      }
      return;
    }
    const otp = parsed.data.otp.join("");
    if (!/^\d{6}$/.test(otp)) return form.setError("otp", { message: t("login.validation.otp") });
    setAuthStatus("verifying");
    const response = await authClient.signIn.emailOtp({ email: parsed.data.email, otp });
    if (!mounted.current) return;
    if (response.error) return handleOtpFailure(response.error);

    setAuthStatus("idle");
    setResentCode(false);
    clearCooldown();
    const { hash, origin, search } = window.location;
    const destination = mergeReturnToHash(returnTo, hash);
    const redirectUrl = signInRedirectUrl(response, origin, destination, search);

    if (redirectUrl) {
      window.location.assign(redirectUrl);
      return;
    }

    window.location.assign(destination);
  }

  async function resendCode(verificationToken: string | undefined) {
    if (cooldownRemaining > 0) return;
    resetOtpState();
    form.setFocus("otp");

    const result = await resendSignInOtp({
      email: form.getValues("email").trim(),
      verificationToken,
    });
    if (!mounted.current) return;

    if (!result.ok) {
      setResentCode(false);
      if (result.retryAfter > 0) startCooldown(result.retryAfter);
      setFormError(
        resendOtpErrorMessage(result.code, {
          capacity: t("login.status.emailCapacity"),
          emailUnavailable: t("emailUnavailable.description"),
          failed: t("login.status.resendFailed"),
          rateLimited: t("login.status.resendRateLimited"),
          verificationFailed: t("login.status.verificationFailed"),
        }),
      );
      return;
    }

    setResentCode(true);
    startCooldown(result.retryAfter);
  }

  function editEmail() {
    resetOtpState();
    setResentCode(false);
    clearCooldown();
    setStep("email");
  }

  if (isOtpStep) {
    return (
      <OtpStep
        attempts={authAttempts}
        cooldownRemaining={cooldownRemaining}
        control={form.control}
        devOtpCode={devOtpCode}
        email={form.getValues("email").trim()}
        formError={formError}
        humanVerificationRequired={humanVerificationRequired}
        dataResidencyMessage={dataResidencyMessage}
        onBack={editEmail}
        onDigitEntry={clearOtpErrorOnDigit}
        onResend={resendCode}
        onSubmit={form.handleSubmit(verifyCode)}
        otpError={errors.otp ? t("login.validation.otp") : undefined}
        resentCode={resentCode}
        status={authStatus}
      />
    );
  }

  return (
    <LoginEmailStep
      key={emailStepKey}
      capacity={capacity}
      capacityMiss={capacityMiss}
      demoEmail={demoEmail}
      dataResidencyMessage={dataResidencyMessage}
      emailSignInUnavailable={emailSignInUnavailable}
      enabledProviders={enabledProviders}
      errors={errors}
      formError={formError}
      humanVerificationField={humanVerificationRequired ? verification.field : null}
      isSubmitting={isSubmitting}
      legalConsentLinks={legalConsentLinks}
      onProviderSignIn={(provider) => void signInWithProvider(provider)}
      onSubmit={form.handleSubmit(requestCode)}
      register={form.register}
      verificationReady={!humanVerificationRequired || verification.ok}
      socialProvider={socialProvider}
    />
  );
}
