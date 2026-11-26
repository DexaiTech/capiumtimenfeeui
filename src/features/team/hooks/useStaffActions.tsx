import { useState, type ReactNode } from 'react';

import { ConfirmDialog, useToast, type DropdownItem } from '@/components/ui';
import { OWNER_ROLE_KEY, PERMISSIONS } from '@/constants/permissions';
import { useAuth } from '@/features/auth';
import { useOrg } from '@/features/organizations';
import { useRoles } from '@/features/settings';

import {
  useReactivateStaff,
  useResetPassword,
  useResetTwoFactor,
  useUnlinkLogin,
  useUnlockLogin,
} from '../api';
import { ChangeRoleDialog } from '../components/staff/ChangeRoleDialog';
import { DeactivateStaffDialog } from '../components/staff/DeactivateStaffDialog';
import { DeleteStaffDialog } from '../components/staff/DeleteStaffDialog';
import { EditStaffPanel } from '../components/staff/EditStaffPanel';
import { InviteStaffDialog } from '../components/staff/InviteStaffDialog';
import { LinkLoginDialog } from '../components/staff/LinkLoginDialog';
import type { TemporaryPassword } from '../components/staff/TemporaryPasswordDialog';
import type { StaffMember } from '../types';
import { describeFailure, dialogError } from '../utils/errors';

type DialogType =
  | 'edit'
  | 'role'
  | 'deactivate'
  | 'invite'
  | 'link'
  | 'unlink'
  | 'reset'
  | 'unlock'
  | 'reset2fa'
  | 'delete';
interface DialogState {
  type: DialogType;
  staff: StaffMember;
}

export interface UseStaffActionsOptions {
  /** Shows a temporary password once (a reset, or a login linked with an account). */
  onSecret: (secret: TemporaryPassword) => void;
  /**
   * What "Edit" does. The staff list opens the person's page; without this the edit dialog
   * opens in place (on the person's own page).
   */
  onEdit?: (member: StaffMember) => void;
  /** Called after a person was deleted (their page no longer exists). */
  onDeleted?: (member: StaffMember) => void;
}

/**
 * Where each action sits in the staff grid, so it is in the same place on every row (APT77):
 * the record, sign-in, then status, and Delete last. Invite (no login yet, or an invitation not
 * accepted) and Reset password (an active login) never show together, nor do Link and Unlink.
 */
export const STAFF_ACTION_SLOTS: ReadonlyArray<string | ReadonlyArray<string>> = [
  'edit',
  'role',
  ['invite', 'reset'],
  ['link', 'unlink'],
  'unlock',
  'reset2fa',
  'reactivate',
  'deactivate',
  'delete',
];

export interface StaffActions {
  /** The menu of one person: what the caller may do with them, by permission and state. */
  actionsFor: (member: StaffMember) => DropdownItem[];
  /** Opens the edit panel for a person. */
  edit: (member: StaffMember) => void;
  /** Every dialog the actions open; render it once. */
  dialogs: ReactNode;
  /** The edit form, an inline panel: render it once, above the content it edits. */
  editPanel: ReactNode;
}

/**
 * The actions on a staff member (edit, change role, invite or link a login, reset a password,
 * deactivate, reactivate, delete) with the dialogs they open: shared by the staff list and by
 * a person's own page, so both offer exactly the same things to the same people.
 */
export function useStaffActions({
  onSecret,
  onEdit,
  onDeleted,
}: UseStaffActionsOptions): StaffActions {
  const { role: myRole, can } = useOrg();
  const { user } = useAuth();
  const { toast } = useToast();
  const canUpdate = can(PERMISSIONS.memberUpdate);
  const canRemove = can(PERMISSIONS.memberRemove);
  const canInvite = can(PERMISSIONS.memberInvite);
  const canReadRoles = can(PERMISSIONS.roleRead);
  const isOwner = myRole.system_key === OWNER_ROLE_KEY;

  // The role list needs `role.read`; without it "Change role" is not offered.
  const roles = useRoles({ enabled: canReadRoles });
  const reactivate = useReactivateStaff();
  const unlink = useUnlinkLogin();
  const reset = useResetPassword();
  const unlock = useUnlockLogin();
  const resetTwoFactor = useResetTwoFactor();

  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [refusal, setRefusal] = useState<{ message: string; requestId?: string } | null>(null);
  const open = (type: DialogType, member: StaffMember) => {
    setRefusal(null);
    setDialog({ type, staff: member });
  };
  const close = () => setDialog(null);

  const doReactivate = (member: StaffMember) => {
    reactivate.mutate(member.id, {
      onSuccess: () => toast({ tone: 'success', title: `${member.full_name} reactivated` }),
      onError: (error) =>
        toast({ tone: 'error', ...describeFailure(error, 'Could not reactivate') }),
    });
  };

  const confirmUnlink = () => {
    if (dialog?.type !== 'unlink') return;
    const member = dialog.staff;
    unlink.mutate(member.id, {
      onSuccess: () => {
        toast({ tone: 'success', title: `${member.full_name} can no longer sign in` });
        close();
      },
      onError: (error) => setRefusal(dialogError(error)),
    });
  };

  const confirmUnlock = () => {
    if (dialog?.type !== 'unlock') return;
    const member = dialog.staff;
    unlock.mutate(member.id, {
      onSuccess: () => {
        toast({ tone: 'success', title: `${member.full_name} can sign in again` });
        close();
      },
      onError: (error) => setRefusal(dialogError(error)),
    });
  };

  const confirmResetTwoFactor = () => {
    if (dialog?.type !== 'reset2fa') return;
    const member = dialog.staff;
    resetTwoFactor.mutate(member.id, {
      onSuccess: () => {
        toast({
          tone: 'success',
          title: `Two-factor sign-in reset for ${member.full_name}`,
          description: 'They were signed out and sign in with their password alone.',
        });
        close();
      },
      onError: (error) => setRefusal(dialogError(error)),
    });
  };

  const confirmReset = () => {
    if (dialog?.type !== 'reset') return;
    const member = dialog.staff;
    const box: { password: string | null } = { password: null };
    reset.mutate(
      { staffId: member.id, onSecret: (password) => (box.password = password) },
      {
        onSuccess: () => {
          close();
          if (box.password !== null) {
            onSecret({
              fullName: member.full_name,
              email: member.login_email ?? member.email ?? '',
              password: box.password,
              kind: 'reset',
            });
          }
        },
        onError: (error) => setRefusal(dialogError(error)),
      },
    );
  };

  const actionsFor = (member: StaffMember): DropdownItem[] => {
    const isSelf = member.id === user?.id;
    // Only an Owner changes another Owner.
    const ownerLocked = member.role.system_key === OWNER_ROLE_KEY && !isOwner;
    // A deleted user is only kept for their records: the one thing left is to bring them back.
    if (member.status === 'deleted') {
      return canUpdate && !ownerLocked
        ? [{ id: 'reactivate', label: 'Reactivate', onSelect: () => doReactivate(member) }]
        : [];
    }
    const left = member.status === 'left';
    const active = member.status === 'active';
    const items: DropdownItem[] = [];
    const add = (id: string, label: string, type: DialogType) =>
      items.push({ id, label, onSelect: () => open(type, member) });

    if (canUpdate) {
      items.push({
        id: 'edit',
        label: onEdit ? 'Edit' : 'Edit details',
        onSelect: () => (onEdit ? onEdit(member) : open('edit', member)),
      });
    }
    if (canUpdate && canReadRoles && member.has_login && !isSelf && !ownerLocked && !left) {
      add('role', 'Change role', 'role');
    }
    if (canInvite && active && (!member.has_login || member.login_status === 'invited')) {
      add(
        'invite',
        member.login_status === 'invited' ? 'Resend invitation' : 'Invite to sign in',
        'invite',
      );
    }
    if (canInvite && active && !member.has_login) add('link', 'Link login', 'link');
    if (canRemove && member.has_login && !isSelf && !ownerLocked) {
      add('unlink', 'Unlink login', 'unlink');
    }
    if (canUpdate && member.login_status === 'active' && active && !isSelf && !ownerLocked) {
      add('reset', 'Reset password', 'reset');
    }
    // Account security (the OneLogin rules): a locked login, a lost authenticator phone.
    if (canRemove && member.has_login && member.locked_until && !isSelf && !ownerLocked) {
      add('unlock', 'Unlock login', 'unlock');
    }
    if (canRemove && member.has_login && member.two_factor_enabled && !isSelf && !ownerLocked) {
      add('reset2fa', 'Reset two-factor sign-in', 'reset2fa');
    }
    if (canUpdate && !active && !isSelf && !ownerLocked) {
      items.push({ id: 'reactivate', label: 'Reactivate', onSelect: () => doReactivate(member) });
    }
    if (canRemove && !left && !isSelf && !ownerLocked)
      add('deactivate', 'Deactivate', 'deactivate');
    if (canRemove && !isSelf && !ownerLocked) {
      items.push({ id: 'separator', separator: true });
      items.push({
        id: 'delete',
        label: 'Delete',
        tone: 'danger',
        onSelect: () => open('delete', member),
      });
    }
    return items;
  };

  // An inline panel, not a dialog: the page renders it above its content.
  const editPanel = (
    <EditStaffPanel staff={dialog?.type === 'edit' ? dialog.staff : null} onClose={close} />
  );

  const dialogs = (
    <>
      <ChangeRoleDialog
        staff={dialog?.type === 'role' ? dialog.staff : null}
        roles={roles.data ?? []}
        onClose={close}
      />
      <DeactivateStaffDialog
        staff={dialog?.type === 'deactivate' ? dialog.staff : null}
        onClose={close}
      />
      <InviteStaffDialog
        staff={dialog?.type === 'invite' ? dialog.staff : null}
        roles={roles.data ?? []}
        onClose={close}
      />
      <LinkLoginDialog
        staff={dialog?.type === 'link' ? dialog.staff : null}
        roles={roles.data ?? []}
        onClose={close}
        onLinked={(linked) => {
          close();
          if (linked.secret) onSecret(linked.secret);
        }}
      />
      <DeleteStaffDialog
        staff={dialog?.type === 'delete' ? dialog.staff : null}
        onClose={close}
        onDeleted={onDeleted}
        onDeactivateInstead={(member) => open('deactivate', member)}
      />
      <ConfirmDialog
        open={dialog?.type === 'unlink'}
        onClose={close}
        onConfirm={confirmUnlink}
        title="Unlink login?"
        confirmLabel="Unlink login"
        loading={unlink.isPending}
        error={refusal}
      >
        <p>
          <strong className="font-medium text-text">{dialog?.staff.full_name}</strong> keeps their
          record and history but can no longer sign in. Their sessions end and everyone they approve
          loses their approver.
        </p>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog?.type === 'unlock'}
        onClose={close}
        onConfirm={confirmUnlock}
        title="Unlock login?"
        confirmLabel="Unlock login"
        tone="default"
        loading={unlock.isPending}
        error={refusal}
      >
        <p>
          <strong className="font-medium text-text">{dialog?.staff.full_name}</strong> was locked
          out after too many failed sign-ins. Unlocking lets them try again straight away.
        </p>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog?.type === 'reset2fa'}
        onClose={close}
        onConfirm={confirmResetTwoFactor}
        title="Reset two-factor sign-in?"
        confirmLabel="Reset two-factor"
        loading={resetTwoFactor.isPending}
        error={refusal}
      >
        <p>
          <strong className="font-medium text-text">{dialog?.staff.full_name}</strong> will be
          signed out everywhere and sign in with their password alone until they set up two-factor
          sign-in again. Use it when their phone is lost or replaced.
        </p>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog?.type === 'reset'}
        onClose={close}
        onConfirm={confirmReset}
        title="Reset password?"
        confirmLabel="Reset password"
        tone="default"
        loading={reset.isPending}
        error={refusal}
      >
        <p>
          <strong className="font-medium text-text">{dialog?.staff.full_name}</strong> will be
          signed out everywhere and get a new temporary password, which you will see once. They must
          change it at their next sign-in.
        </p>
      </ConfirmDialog>
    </>
  );

  return { actionsFor, edit: (member) => open('edit', member), dialogs, editPanel };
}
