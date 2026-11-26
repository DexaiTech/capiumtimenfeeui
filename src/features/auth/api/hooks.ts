import { useMutation } from '@tanstack/react-query';

import { startSession } from '@/services/api';
import { isTwoFactorChallenge } from '@/types/models';

import type { LoginValues, RegisterValues, ResetPasswordValues } from '../schemas';
import { authApi } from './authApi';

export function useLogin() {
  return useMutation({
    mutationFn: (values: LoginValues) => authApi.login(values),
    // Stores the access token in memory; the AuthProvider reacts to the session event.
    // A two-factor challenge starts no session: the form asks for the code first.
    onSuccess: (result) => {
      if (!isTwoFactorChallenge(result)) startSession(result);
    },
  });
}

/** The second step of a two-factor sign-in; a right code starts the session. */
export function useValidateTwoFactor() {
  return useMutation({
    mutationFn: ({ challengeToken, code }: { challengeToken: string; code: string }) =>
      authApi.validateTwoFactor(challengeToken, code),
    onSuccess: (auth) => startSession(auth),
  });
}

export function useRegister() {
  return useMutation({ mutationFn: (values: RegisterValues) => authApi.register(values) });
}

export function useVerifyEmail() {
  return useMutation({ mutationFn: (token: string) => authApi.verifyEmail(token) });
}

export function useResendVerification() {
  return useMutation({ mutationFn: (email: string) => authApi.resendVerification(email) });
}

export function useForgotPassword() {
  return useMutation({ mutationFn: (email: string) => authApi.forgotPassword(email) });
}

export function useResetPassword() {
  return useMutation({
    mutationFn: ({ token, values }: { token: string; values: ResetPasswordValues }) =>
      authApi.resetPassword(token, values),
  });
}
