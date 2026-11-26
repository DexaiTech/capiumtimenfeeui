import { zodResolver } from '@hookform/resolvers/zod';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { useForm } from 'react-hook-form';

import { FormAlert, useSubmitError } from '@/components/forms';
import { Button, Input, useToast } from '@/components/ui';
import { isApiError } from '@/services/api';

import { useValidateTwoFactor } from '../api/hooks';
import { twoFactorCodeSchema, type TwoFactorCodeValues } from '../schemas';

const FIELDS = ['code'] as const;
/** Answers after which this challenge is over: the person starts again with the password. */
const RESTART_CODES = new Set([
  'AUTH_MFA_CHALLENGE_INVALID',
  'AUTH_MFA_TOO_MANY_ATTEMPTS',
  'AUTH_ACCOUNT_LOCKED',
]);

export interface TwoFactorStepProps {
  /** `challenge_token` from the password step. */
  challengeToken: string;
  /** Back to the password step, with the reason to show there (none when the person chose it). */
  onRestart: (message?: string) => void;
}

/**
 * The second step of a two-factor sign-in: the six-digit code from the authenticator app.
 * A right code starts the session (the session event moves the person on); a wrong one stays
 * here and says how many tries are left.
 */
export function TwoFactorStep({ challengeToken, onRestart }: TwoFactorStepProps) {
  const validate = useValidateTwoFactor();
  const { toast } = useToast();
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    formState: { errors },
  } = useForm<TwoFactorCodeValues>({
    resolver: zodResolver(twoFactorCodeSchema),
    defaultValues: { code: '' },
  });
  const { submitError, retryIn, handleSubmitError, clearSubmitError } =
    useSubmitError<TwoFactorCodeValues>({ setError, fields: FIELDS });

  const onSubmit = handleSubmit((values) => {
    clearSubmitError();
    const code = values.code.replace(/\s+/g, '');
    validate.mutate(
      { challengeToken, code },
      {
        onSuccess: (auth) =>
          toast({ tone: 'success', title: `Welcome back, ${auth.user.full_name}` }),
        onError: (error) => {
          if (isApiError(error) && RESTART_CODES.has(error.code)) {
            onRestart(error.message);
            return;
          }
          if (isApiError(error) && error.code === 'AUTH_MFA_CODE_INVALID') {
            const details = error.details as { attempts_left?: number } | undefined;
            const left = details?.attempts_left;
            setValue('code', '');
            setError(
              'code',
              {
                message:
                  left === undefined
                    ? error.message
                    : `${error.message} ${left} ${left === 1 ? 'try' : 'tries'} left.`,
              },
              { shouldFocus: true },
            );
            return;
          }
          handleSubmitError(error);
        },
      },
    );
  });

  return (
    <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-4">
      <div className="flex items-start gap-3 rounded-md border border-border bg-surface-sunken p-3">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary-text" aria-hidden="true" />
        <p className="text-sm text-text-muted">
          Open your authenticator app and enter the 6-digit code for Capium Time &amp; Fees.
        </p>
      </div>
      <Input
        label="Authentication code"
        required
        autoFocus
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={7}
        leftIcon={<KeyRound className="size-4" />}
        placeholder="123456"
        error={errors.code?.message}
        {...register('code')}
      />
      {submitError ? (
        <FormAlert message={submitError.message} requestId={submitError.requestId} />
      ) : null}
      <Button
        type="submit"
        variant="primary"
        size="lg"
        fullWidth
        loading={validate.isPending}
        disabled={retryIn > 0}
      >
        Verify and sign in
      </Button>
      <Button type="button" variant="ghost" fullWidth onClick={() => onRestart()}>
        Use a different account
      </Button>
    </form>
  );
}
