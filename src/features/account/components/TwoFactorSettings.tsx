import { zodResolver } from '@hookform/resolvers/zod';
import { KeyRound, ShieldCheck, ShieldOff } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState, type ComponentProps } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { FormAlert, PasswordField, useSubmitError } from '@/components/forms';
import { Button, Input, useToast } from '@/components/ui';
import { twoFactorCodeField, twoFactorCodeSchema, type TwoFactorCodeValues } from '@/features/auth';
import type { TwoFactorSetup, User } from '@/types/models';

import { useDisableTwoFactor, useEnableTwoFactor, useSetupTwoFactor } from '../api/hooks';

const disableSchema = z.object({
  password: z.string().min(1, 'Enter your password'),
  code: twoFactorCodeField,
});
type DisableValues = z.input<typeof disableSchema>;

/** The secret in groups of four, easier to type into an app by hand. */
function grouped(secret: string): string {
  return secret.replace(/(.{4})(?=.)/g, '$1 ');
}

function withoutSpaces(code: string): string {
  return code.replace(/\s+/g, '');
}

type CodeInputProps = Omit<ComponentProps<typeof Input>, 'label'>;

function CodeInput(props: CodeInputProps) {
  return (
    <Input
      label="Code from the app"
      required
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={7}
      leftIcon={<KeyRound className="size-4" />}
      placeholder="123456"
      {...props}
    />
  );
}

function ConfirmSetup({ setup, onDone }: { setup: TwoFactorSetup; onDone: () => void }) {
  const enable = useEnableTwoFactor();
  const { toast } = useToast();
  const [qr, setQr] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<TwoFactorCodeValues>({
    resolver: zodResolver(twoFactorCodeSchema),
    defaultValues: { code: '' },
  });
  const { submitError, handleSubmitError, clearSubmitError } = useSubmitError<TwoFactorCodeValues>({
    setError,
    fields: ['code'],
  });

  useEffect(() => {
    let current = true;
    QRCode.toDataURL(setup.otpauth_uri, { margin: 1, width: 192 })
      .then((url) => {
        if (current) setQr(url);
      })
      .catch(() => {
        if (current) setQr(null);
      });
    return () => {
      current = false;
    };
  }, [setup.otpauth_uri]);

  const onSubmit = handleSubmit((values) => {
    clearSubmitError();
    enable.mutate(withoutSpaces(values.code), {
      onSuccess: () => {
        toast({
          tone: 'success',
          title: 'Two-factor sign-in is on',
          description: 'Other devices were signed out.',
        });
        onDone();
      },
      onError: handleSubmitError,
    });
  });

  return (
    <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-4">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-text-muted">
        <li>
          Open an authenticator app (Microsoft Authenticator, Google Authenticator, 1Password).
        </li>
        <li>Scan the QR code, or type the key below.</li>
        <li>Enter the 6-digit code the app shows.</li>
      </ol>
      <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
        {qr ? (
          <img
            src={qr}
            alt="QR code for your authenticator app"
            width={192}
            height={192}
            className="rounded-md border border-border bg-white p-1"
          />
        ) : null}
        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium text-text">Key</span>
          <code
            className="rounded-sm bg-surface-sunken px-2 py-1 font-mono text-sm break-all text-text"
            aria-label="Authenticator key"
          >
            {grouped(setup.secret)}
          </code>
          <span className="text-xs text-text-muted">Shown once. Keep it private.</span>
        </div>
      </div>
      <CodeInput {...register('code')} error={errors.code?.message} />
      {submitError ? (
        <FormAlert message={submitError.message} requestId={submitError.requestId} />
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" loading={enable.isPending}>
          Turn on
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function TurnOff() {
  const disable = useDisableTwoFactor();
  const { toast } = useToast();
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<DisableValues>({
    resolver: zodResolver(disableSchema),
    defaultValues: { password: '', code: '' },
  });
  const { submitError, handleSubmitError, clearSubmitError } = useSubmitError<DisableValues>({
    setError,
    fields: ['password', 'code'],
  });

  const onSubmit = handleSubmit((values) => {
    clearSubmitError();
    disable.mutate(
      { password: values.password, code: withoutSpaces(values.code) },
      {
        onSuccess: () => {
          reset();
          toast({ tone: 'success', title: 'Two-factor sign-in is off' });
        },
        onError: handleSubmitError,
      },
    );
  });

  return (
    <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-4">
      <PasswordField
        label="Current password"
        required
        autoComplete="current-password"
        error={errors.password?.message}
        {...register('password')}
      />
      <CodeInput {...register('code')} error={errors.code?.message} />
      {submitError ? (
        <FormAlert message={submitError.message} requestId={submitError.requestId} />
      ) : null}
      <div>
        <Button
          type="submit"
          variant="danger"
          loading={disable.isPending}
          leftIcon={<ShieldOff className="size-4" aria-hidden="true" />}
        >
          Turn off two-factor sign-in
        </Button>
      </div>
    </form>
  );
}

/**
 * Two-factor sign-in of the current user: set up with an authenticator app (QR code or key,
 * confirmed with a first code), or turned off with the password and a code. Turning it on or
 * off signs out the other devices.
 */
export function TwoFactorSettings({ user }: { user: User }) {
  const setup = useSetupTwoFactor();
  const [pending, setPending] = useState<TwoFactorSetup | null>(null);
  const { toast } = useToast();

  if (user.two_factor_enabled) {
    return (
      <div className="flex flex-col gap-5">
        <p className="flex items-center gap-2 text-sm text-text">
          <ShieldCheck className="size-5 shrink-0 text-primary-text" aria-hidden="true" />
          Two-factor sign-in is on: you enter a code from your authenticator app after your
          password.
        </p>
        <TurnOff />
      </div>
    );
  }
  if (pending) return <ConfirmSetup setup={pending} onDone={() => setPending(null)} />;
  return (
    <div className="flex flex-col items-start gap-4">
      <p className="text-sm text-text-muted">
        Protect your account with a code from an authenticator app on your phone, asked for after
        your password every time you sign in.
      </p>
      <Button
        variant="primary"
        loading={setup.isPending}
        leftIcon={<ShieldCheck className="size-4" aria-hidden="true" />}
        onClick={() =>
          setup.mutate(undefined, {
            onSuccess: setPending,
            onError: () =>
              toast({ tone: 'error', title: 'Could not start the set-up. Please try again.' }),
          })
        }
      >
        Set up two-factor sign-in
      </Button>
    </div>
  );
}
