"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { KeyRoundIcon, LogInIcon, MailIcon, SmartphoneIcon } from "lucide-react";
import type { CountryCode } from "libphonenumber-js";
import { toast } from "sonner";

import { ButtonLabel } from "@/components/shared/ButtonLabel";
import { FormField } from "@/components/shared/FormField";
import { PhoneNumberInput } from "@/components/shared/PhoneNumberInput";
import { Spinner } from "@/components/shared/Spinner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCaughtErrorMessage, requestJson } from "@/lib/api-client";
import {
  getCustomerPrivacyHref,
  withPublicCustomerContext,
} from "@/lib/customer-navigation";
import { cn } from "@/lib/utils";
import { DEFAULT_COUNTRY_CODE } from "@/lib/countries";
import {
  isValidCustomerPhone,
  normalizeCustomerPhone,
} from "@/lib/validations/customer";

export type CustomerAuthProviders = {
  apple: boolean;
  email: boolean;
  facebook: boolean;
  google: boolean;
  phone: boolean;
};

type CustomerLoginFormProps = {
  className?: string;
  defaultPhoneCountryCode?: CountryCode;
  description?: string;
  orderingPointQrSlug?: string;
  routeSlug?: string;
  onSignedIn?: (contact: { email?: string; phone?: string }) => void;
  onBeforeRedirect?: () => void;
  providers: CustomerAuthProviders;
  redirectTo?: string;
  title?: string;
};

export function CustomerLoginForm({
  className,
  defaultPhoneCountryCode = DEFAULT_COUNTRY_CODE,
  description = "Your orders will be saved to your account for easy tracking and reordering.",
  orderingPointQrSlug,
  routeSlug,
  onSignedIn,
  onBeforeRedirect,
  providers,
  redirectTo,
  title = "Sign in to continue",
}: CustomerLoginFormProps) {
  const router = useRouter();
  const [startingProvider, setStartingProvider] = useState<
    "apple" | "facebook" | "google" | null
  >(null);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [retrySeconds, setRetrySeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [isRequestingCode, setIsRequestingCode] = useState(false);
  const [isVerifyingCode, setIsVerifyingCode] = useState(false);
  const [loginMethod, setLoginMethod] = useState<"email" | "phone">(
    providers.email ? "email" : "phone",
  );
  const [phone, setPhone] = useState("");
  const [phoneCountryCode, setPhoneCountryCode] = useState<CountryCode>(
    defaultPhoneCountryCode,
  );
  const [phoneCode, setPhoneCode] = useState("");
  const [phoneStep, setPhoneStep] = useState<"phone" | "code">("phone");
  const hasSocialProvider = providers.google || providers.apple || providers.facebook;
  const privacyHref = getCustomerPrivacyHref({
    orderingPointQrSlug,
    routeSlug,
  });

  useEffect(() => {
    if (retrySeconds <= 0) {
      return;
    }

    const timer = window.setTimeout(() => {
      setRetrySeconds((seconds) => Math.max(0, seconds - 1));
    }, 1_000);

    return () => window.clearTimeout(timer);
  }, [retrySeconds]);

  function getRedirectTarget() {
    return redirectTo ?? window.location.href;
  }

  async function startSocialLogin(
    provider: "apple" | "facebook" | "google",
    providerLabel: string,
  ) {
    setStartingProvider(provider);
    setError(null);

    try {
      const response = await requestJson<{ authorizationUrl: string }>(
        withPublicCustomerContext("/api/customer/auth/oauth-context", {
          orderingPointQrSlug,
          routeSlug,
        }),
        {
          body: { provider, returnTo: getRedirectTarget() },
          fallbackError: `${providerLabel} sign-in is temporarily unavailable.`,
        },
      );
      onBeforeRedirect?.();
      window.location.assign(response.authorizationUrl);
    } catch (loginError) {
      setError(
        getCaughtErrorMessage(
          loginError,
          `${providerLabel} sign-in could not be started. Please try again.`,
        ),
      );
      setStartingProvider(null);
    }
  }

  async function requestCode() {
    const normalizedEmail = email.trim().toLowerCase();

    if (!/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
      setError("Enter a valid email address.");
      return;
    }

    setIsRequestingCode(true);
    setError(null);

    try {
      await requestJson(
        withPublicCustomerContext("/api/customer/auth/request-code", {
          orderingPointQrSlug,
          routeSlug,
        }),
        {
          body: { email: normalizedEmail },
          fallbackError: "The sign-in code could not be sent.",
        },
      );
      setEmail(normalizedEmail);
      setCode("");
      setStep("code");
      setRetrySeconds(60);
      toast.success("Sign-in code sent.");
    } catch (requestError) {
      setError(
        getCaughtErrorMessage(requestError, "The sign-in code could not be sent."),
      );
    } finally {
      setIsRequestingCode(false);
    }
  }

  async function verifyCode() {
    if (!/^\d{6}$/.test(code.trim())) {
      setError("Enter the six-digit code.");
      return;
    }

    setIsVerifyingCode(true);
    setError(null);

    try {
      const result = await signIn("customer-email-otp", {
        code: code.trim(),
        email,
        redirect: false,
        redirectTo: getRedirectTarget(),
      });

      if (!result.ok) {
        setError("The code is invalid or has expired. Request a new code and try again.");
        return;
      }

      toast.success("Signed in successfully.");

      if (onSignedIn) {
        onSignedIn({ email });
      } else {
        router.replace(getRedirectTarget());
        router.refresh();
      }
    } catch {
      setError("The code could not be verified. Please try again.");
    } finally {
      setIsVerifyingCode(false);
    }
  }

  async function requestPhoneCode() {
    const normalizedPhone = normalizeCustomerPhone(phone, phoneCountryCode);

    if (!isValidCustomerPhone(phone, phoneCountryCode)) {
      setError("Enter a valid mobile number.");
      return;
    }

    setIsRequestingCode(true);
    setError(null);

    try {
      await requestJson(
        withPublicCustomerContext("/api/customer/auth/request-phone-code", {
          orderingPointQrSlug,
          routeSlug,
        }),
        {
          body: { phone: normalizedPhone },
          fallbackError: "The mobile sign-in code could not be sent.",
        },
      );
      setPhone(normalizedPhone);
      setPhoneCode("");
      setPhoneStep("code");
      setRetrySeconds(60);
      toast.success("Mobile sign-in code sent.");
    } catch (requestError) {
      setError(
        getCaughtErrorMessage(
          requestError,
          "The mobile sign-in code could not be sent.",
        ),
      );
    } finally {
      setIsRequestingCode(false);
    }
  }

  async function verifyPhoneCode() {
    if (!/^\d{4,10}$/.test(phoneCode.trim())) {
      setError("Enter the verification code.");
      return;
    }

    setIsVerifyingCode(true);
    setError(null);

    try {
      const result = await signIn("customer-phone-otp", {
        code: phoneCode.trim(),
        phone,
        redirect: false,
        redirectTo: getRedirectTarget(),
      });

      if (!result.ok) {
        setError("The code is invalid or has expired. Request a new code and try again.");
        return;
      }

      toast.success("Signed in successfully.");

      if (onSignedIn) {
        onSignedIn({ phone });
      } else {
        router.replace(getRedirectTarget());
        router.refresh();
      }
    } catch {
      setError("The code could not be verified. Please try again.");
    } finally {
      setIsVerifyingCode(false);
    }
  }

  return (
    <div className={cn("grid gap-4", className)}>
      <div>
        <p className="font-semibold text-stone-950">{title}</p>
        <p className="mt-1 text-sm text-stone-600">{description}</p>
      </div>

      {providers.email && providers.phone ? (
        <div className="grid grid-cols-2 rounded-lg border border-stone-200 bg-stone-100 p-1">
          <Button
            type="button"
            variant={loginMethod === "email" ? "default" : "ghost"}
            onClick={() => {
              setLoginMethod("email");
              setError(null);
            }}
          >
            <ButtonLabel icon={MailIcon}>Email</ButtonLabel>
          </Button>
          <Button
            type="button"
            variant={loginMethod === "phone" ? "default" : "ghost"}
            onClick={() => {
              setLoginMethod("phone");
              setError(null);
            }}
          >
            <ButtonLabel icon={SmartphoneIcon}>Mobile</ButtonLabel>
          </Button>
        </div>
      ) : null}

      {providers.email && loginMethod === "email" ? (
        step === "email" ? (
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <FormField label="Email address" htmlFor="customer-login-email">
              <Input
                id="customer-login-email"
                type="email"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setError(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void requestCode();
                  }
                }}
                placeholder="you@example.com"
                autoComplete="email"
                disabled={isRequestingCode}
                controlSize="lg"
              />
            </FormField>
            <Button
              type="button"
              onClick={requestCode}
              disabled={isRequestingCode}
              size="xl"
            >
              {isRequestingCode ? (
                <span className="inline-flex items-center gap-2">
                  <Spinner className="text-white" />
                  Sending...
                </span>
              ) : (
                <ButtonLabel icon={MailIcon}>Email me a code</ButtonLabel>
              )}
            </Button>
          </div>
        ) : (
          <div className="grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-stone-600">
                Enter the code sent to <span className="font-medium text-stone-900">{email}</span>.
              </p>
              <Button
                type="button"
                variant="link"
                onClick={() => {
                  setStep("email");
                  setCode("");
                  setError(null);
                }}
                className="h-auto p-0 text-stone-700"
              >
                Change email
              </Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
              <FormField label="Six-digit code" htmlFor="customer-login-code">
                <Input
                  id="customer-login-code"
                  value={code}
                  onChange={(event) => {
                    setCode(event.target.value.replace(/\D/g, "").slice(0, 6));
                    setError(null);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void verifyCode();
                    }
                  }}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  autoComplete="one-time-code"
                  disabled={isVerifyingCode}
                  controlSize="lg"
                />
              </FormField>
              <Button
                type="button"
                onClick={verifyCode}
                disabled={isVerifyingCode}
                size="xl"
              >
                {isVerifyingCode ? (
                  <span className="inline-flex items-center gap-2">
                    <Spinner className="text-white" />
                    Verifying...
                  </span>
                ) : (
                  <ButtonLabel icon={KeyRoundIcon}>Verify code</ButtonLabel>
                )}
              </Button>
            </div>
            <Button
              type="button"
              variant="link"
              onClick={requestCode}
              disabled={isRequestingCode || retrySeconds > 0}
              className="h-auto w-fit p-0 text-stone-700"
            >
              {retrySeconds > 0 ? `Resend code in ${retrySeconds}s` : "Resend code"}
            </Button>
          </div>
        )
      ) : null}

      {providers.phone && loginMethod === "phone" ? (
        phoneStep === "phone" ? (
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <FormField label="Mobile number" htmlFor="customer-login-phone">
              <PhoneNumberInput
                tone="customer"
                id="customer-login-phone"
                value={phone}
                countryCode={phoneCountryCode}
                onCountryCodeChange={setPhoneCountryCode}
                onValueChange={(value) => {
                  setPhone(value);
                  setError(null);
                }}
                autoComplete="tel"
                disabled={isRequestingCode}
                controlSize="lg"
              />
            </FormField>
            <Button
              type="button"
              onClick={requestPhoneCode}
              disabled={isRequestingCode}
              size="xl"
            >
              {isRequestingCode ? (
                <Spinner className="text-white" />
              ) : (
                <ButtonLabel icon={SmartphoneIcon}>Text me a code</ButtonLabel>
              )}
            </Button>
          </div>
        ) : (
          <div className="grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-stone-600">
                Enter the code sent to <span className="font-medium text-stone-900">{phone}</span>.
              </p>
              <Button
                type="button"
                variant="link"
                onClick={() => {
                  setPhoneStep("phone");
                  setPhoneCode("");
                  setError(null);
                }}
                className="h-auto p-0 text-stone-700"
              >
                Change mobile
              </Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
              <FormField label="Verification code" htmlFor="customer-login-phone-code">
                <Input
                  id="customer-login-phone-code"
                  value={phoneCode}
                  onChange={(event) => {
                    setPhoneCode(event.target.value.replace(/\D/g, "").slice(0, 10));
                    setError(null);
                  }}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  disabled={isVerifyingCode}
                  controlSize="lg"
                />
              </FormField>
              <Button
                type="button"
                onClick={verifyPhoneCode}
                disabled={isVerifyingCode}
                size="xl"
              >
                {isVerifyingCode ? (
                  <Spinner className="text-white" />
                ) : (
                  <ButtonLabel icon={KeyRoundIcon}>Verify code</ButtonLabel>
                )}
              </Button>
            </div>
            <Button
              type="button"
              variant="link"
              onClick={requestPhoneCode}
              disabled={isRequestingCode || retrySeconds > 0}
              className="h-auto w-fit p-0 text-stone-700"
            >
              {retrySeconds > 0 ? `Resend code in ${retrySeconds}s` : "Resend code"}
            </Button>
          </div>
        )
      ) : null}

      {hasSocialProvider && (providers.email || providers.phone) ? (
        <div className="flex items-center gap-3 text-xs font-medium uppercase text-stone-400">
          <span className="h-px flex-1 bg-stone-200" />
          Or
          <span className="h-px flex-1 bg-stone-200" />
        </div>
      ) : null}

      {hasSocialProvider ? (
        <div className="grid gap-2 sm:grid-flow-col sm:auto-cols-fr">
          {providers.google ? (
            <Button
              type="button"
              variant="outline"
              size="xl"
              onClick={() => startSocialLogin("google", "Google")}
              disabled={startingProvider !== null}
            >
              {startingProvider === "google" ? (
                <Spinner />
              ) : (
                <ButtonLabel icon={LogInIcon}>Google</ButtonLabel>
              )}
            </Button>
          ) : null}
          {providers.apple ? (
            <Button
              type="button"
              size="xl"
              onClick={() => startSocialLogin("apple", "Apple")}
              disabled={startingProvider !== null}
            >
              {startingProvider === "apple" ? (
                <Spinner className="text-white" />
              ) : (
                <ButtonLabel icon={LogInIcon}>Apple</ButtonLabel>
              )}
            </Button>
          ) : null}
          {providers.facebook ? (
            <Button
              type="button"
              size="xl"
              onClick={() => startSocialLogin("facebook", "Facebook")}
              disabled={startingProvider !== null}
              className="bg-[#1877f2] text-white hover:bg-[#166ad8]"
            >
              {startingProvider === "facebook" ? (
                <Spinner className="text-white" />
              ) : (
                <ButtonLabel icon={LogInIcon}>Facebook</ButtonLabel>
              )}
            </Button>
          ) : null}
        </div>
      ) : !providers.email && !providers.phone ? (
        <p className="text-sm font-medium text-amber-700 dark:text-amber-400">
          Customer login is temporarily unavailable.
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-rose-600">
          {error}
        </p>
      ) : null}

      <p className="text-xs leading-5 text-stone-600">
        Before signing in, read how your account and order information is handled in
        the{" "}
        <Link
          href={privacyHref}
          className="font-medium text-stone-800 underline decoration-stone-300 underline-offset-4 hover:decoration-stone-700"
        >
          privacy notice
        </Link>
        .
      </p>
    </div>
  );
}
