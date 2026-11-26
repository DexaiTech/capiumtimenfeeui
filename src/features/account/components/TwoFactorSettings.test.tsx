import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { testUser } from '@/test/fixtures';
import { renderWithProviders } from '@/test/render';
import { apiPath, fail, ok, server } from '@/test/server';

import { TwoFactorSettings } from './TwoFactorSettings';

const SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
const SETUP = {
  secret: SECRET,
  otpauth_uri: `otpauth://totp/Capium%20Time%20%26%20Fees:ada%40example.com?secret=${SECRET}`,
};

describe('TwoFactorSettings', () => {
  it('sets up two-factor sign-in with the key and a first code', async () => {
    let confirmed: unknown;
    server.use(
      http.post(apiPath('/users/me/2fa/setup'), () => ok(SETUP)),
      http.post(apiPath('/users/me/2fa/verify'), async ({ request }) => {
        confirmed = await request.json();
        return ok({ ...testUser, two_factor_enabled: true });
      }),
    );
    renderWithProviders(<TwoFactorSettings user={{ ...testUser, two_factor_enabled: false }} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Set up two-factor sign-in' }));
    // The key, grouped by four for typing by hand.
    expect(await screen.findByLabelText('Authenticator key')).toHaveTextContent(
      'JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP',
    );
    await user.type(screen.getByLabelText('Code from the app'), '654321');
    await user.click(screen.getByRole('button', { name: 'Turn on' }));

    await waitFor(() => expect(confirmed).toEqual({ code: '654321' }));
    expect(await screen.findByText('Two-factor sign-in is on')).toBeInTheDocument();
  });

  it('shows a wrong first code on the field', async () => {
    server.use(
      http.post(apiPath('/users/me/2fa/setup'), () => ok(SETUP)),
      http.post(apiPath('/users/me/2fa/verify'), () =>
        fail(422, 'MFA_CODE_INVALID', 'The code is incorrect.', {
          details: [{ field: 'code', code: 'invalid', message: 'The code is incorrect.' }],
        }),
      ),
    );
    renderWithProviders(<TwoFactorSettings user={{ ...testUser, two_factor_enabled: false }} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Set up two-factor sign-in' }));
    await user.type(await screen.findByLabelText('Code from the app'), '000000');
    await user.click(screen.getByRole('button', { name: 'Turn on' }));
    expect(await screen.findByText('The code is incorrect.')).toBeInTheDocument();
  });

  it('turns it off with the password and a code', async () => {
    const disable = vi.fn(async ({ request }: { request: Request }) => {
      expect(await request.json()).toEqual({ password: 'my password', code: '123456' });
      return ok({ ...testUser, two_factor_enabled: false });
    });
    server.use(http.post(apiPath('/users/me/2fa/disable'), disable));
    renderWithProviders(<TwoFactorSettings user={{ ...testUser, two_factor_enabled: true }} />);
    const user = userEvent.setup();

    expect(screen.getByText(/Two-factor sign-in is on/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Current password'), 'my password');
    await user.type(screen.getByLabelText('Code from the app'), '123456');
    await user.click(screen.getByRole('button', { name: 'Turn off two-factor sign-in' }));

    await waitFor(() => expect(disable).toHaveBeenCalledOnce());
    expect(await screen.findByText('Two-factor sign-in is off')).toBeInTheDocument();
  });
});
