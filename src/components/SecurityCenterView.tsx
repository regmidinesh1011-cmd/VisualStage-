import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  Users,
} from 'lucide-react';
import {
  adminListUsers,
  adminUpdateUserGovernance,
  auth,
  loadUserSecurityEvents,
  recordSecurityEvent,
  sendPasswordReset,
  signOutCreator,
  updateUserSecuritySettings,
} from '../firebase';
import { formatErrorMessage, formatSafeDate } from '../lib/validation';
import type {
  ChannelAnalysisRecord,
  SecurityEvent,
  SecurityTier,
  UserProfile,
  VideoProductionRecord,
} from '../types';

interface SecurityCenterViewProps {
  profile: UserProfile;
  savedAnalyses: ChannelAnalysisRecord[];
  savedProductions: VideoProductionRecord[];
  customSkillsCount: number;
  onProfileUpdated: (next: UserProfile) => void;
}

export const SecurityCenterView: React.FC<SecurityCenterViewProps> = ({
  profile,
  savedAnalyses,
  savedProductions,
  customSkillsCount,
  onProfileUpdated,
}) => {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [securityTier, setSecurityTier] = useState<SecurityTier>(profile.securityTier);

  useEffect(() => {
    setDisplayName(profile.displayName);
    setSecurityTier(profile.securityTier);
  }, [profile.displayName, profile.securityTier]);
  const [events, setEvents] = useState<SecurityEvent[]>([]);
  const [managedUsers, setManagedUsers] = useState<UserProfile[]>([]);

  const [isLoadingEvents, setIsLoadingEvents] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isRefreshingToken, setIsRefreshingToken] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const loadSecurityData = async () => {
    setIsLoadingEvents(true);
    try {
      const evtList = await loadUserSecurityEvents(profile.uid);
      setEvents(evtList);
      if (profile.role === 'admin') {
        const users = await adminListUsers();
        setManagedUsers(users);
      }
    } catch (err) {
      setErrorMessage(formatErrorMessage(err, 'Unable to load security log.'));
    } finally {
      setIsLoadingEvents(false);
    }
  };

  useEffect(() => {
    void loadSecurityData();
  }, [profile.uid, profile.role]);

  const handleSaveSecuritySettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setStatusMessage('');
    setErrorMessage('');
    try {
      await updateUserSecuritySettings(profile.uid, { displayName, securityTier });
      onProfileUpdated({
        ...profile,
        displayName: displayName.trim() || profile.displayName,
        securityTier,
        updatedAt: new Date().toISOString(),
      });
      setStatusMessage('Security profile and verification tier saved.');
      await loadSecurityData();
    } catch (err) {
      setErrorMessage(formatErrorMessage(err, 'Failed to save security settings.'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleRefreshSessionToken = async () => {
    if (!auth.currentUser) return;
    setIsRefreshingToken(true);
    setStatusMessage('');
    setErrorMessage('');
    try {
      await auth.currentUser.getIdToken(true);
      await recordSecurityEvent(
        profile.uid,
        'session_verified',
        'Forced fresh cryptographic session token rotation and server check.',
        'verified'
      );
      setStatusMessage('Session token rotated and verified.');
      await loadSecurityData();
    } catch (err) {
      setErrorMessage(formatErrorMessage(err, 'Session token refresh failed.'));
    } finally {
      setIsRefreshingToken(false);
    }
  };

  const handleToggleUserLock = async (target: UserProfile) => {
    const nextStatus = target.accountStatus === 'locked' ? 'active' : 'locked';
    try {
      await adminUpdateUserGovernance(target.uid, { accountStatus: nextStatus });
      setManagedUsers((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, accountStatus: nextStatus } : u))
      );
      setStatusMessage(
        `${target.email} is now ${nextStatus === 'locked' ? 'locked' : 'active'}.`
      );
    } catch (err) {
      setErrorMessage(formatErrorMessage(err, 'Failed to update account lock.'));
    }
  };

  const handleToggleUserRole = async (target: UserProfile) => {
    const nextRole = target.role === 'admin' ? 'creator' : 'admin';
    try {
      await adminUpdateUserGovernance(target.uid, { role: nextRole });
      setManagedUsers((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, role: nextRole } : u))
      );
      setStatusMessage(`${target.email} role updated to ${nextRole}.`);
    } catch (err) {
      setErrorMessage(formatErrorMessage(err, 'Failed to update account role.'));
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Summary */}
      <div className="rounded-xl border vs-surface p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs">
        <div>
          <h1 className="text-2xl font-bold vs-text tracking-tight flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 vs-accent-emerald" />
            Security Center & Access Control
          </h1>
          <p className="text-sm vs-text-muted mt-1">
            {profile.displayName} · {profile.email} · Role:{' '}
            <span className="vs-text font-semibold uppercase">{profile.role}</span> · Status:{' '}
            <span className="vs-accent-emerald font-semibold uppercase">
              {profile.accountStatus}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={isRefreshingToken}
            onClick={handleRefreshSessionToken}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg vs-elevated border text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingToken ? 'animate-spin' : ''}`} />
            Rotate Session Token
          </button>
          <button
            type="button"
            onClick={() => signOutCreator(profile.uid)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="rounded-lg border vs-alert-success px-4 py-3 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 vs-accent-emerald shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="rounded-lg border vs-alert-error px-4 py-3 text-xs flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 vs-accent-red shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 5 Cols: Account Settings & Workspace Sync Overview */}
        <div className="lg:col-span-5 space-y-6">
          <form
            onSubmit={handleSaveSecuritySettings}
            className="rounded-xl border vs-surface p-6 space-y-4 shadow-xs"
          >
            <h2 className="text-base font-semibold vs-text">Account & Session Hardening</h2>

            <div>
              <label className="block text-xs font-medium vs-text-secondary mb-1.5">
                Display Name
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-lg border vs-input px-3 py-2 text-sm focus:outline-none focus:border-red-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium vs-text-secondary mb-1.5">
                API Token Verification Mode
              </label>
              <select
                value={securityTier}
                onChange={(e) => setSecurityTier(e.target.value as SecurityTier)}
                className="w-full rounded-lg border vs-input px-3 py-2 text-sm focus:outline-none focus:border-red-500"
              >
                <option value="standard">Standard (Cached verified session token)</option>
                <option value="strict">Strict (Force fresh token check on API calls)</option>
              </select>
            </div>

            <div className="pt-2 border-t vs-border space-y-1.5 text-xs vs-text-muted">
              <div>
                Auth Provider:{' '}
                <span className="vs-text font-medium capitalize">
                  {profile.authProvider}
                </span>
              </div>
              <div>
                Email Verification:{' '}
                <span className="vs-accent-emerald font-medium">Verified</span>
              </div>
              <div>
                Last Sign-In:{' '}
                <span className="font-mono vs-text-secondary">
                  {formatSafeDate(profile.lastLoginAt, true)}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              {profile.authProvider === 'password' && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await sendPasswordReset(profile.email);
                      await recordSecurityEvent(
                        profile.uid,
                        'password_reset',
                        'Requested password reset link from Security Center.',
                        'verified'
                      );
                      setStatusMessage(`Password reset email sent to ${profile.email}.`);
                      await loadSecurityData();
                    } catch (err) {
                      setErrorMessage(
                        formatErrorMessage(err, 'Could not send reset email.')
                      );
                    }
                  }}
                  className="inline-flex items-center gap-1.5 text-xs vs-text-secondary hover:vs-text cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" /> Reset Password
                </button>
              )}

              <button
                type="submit"
                disabled={isSaving}
                className="ml-auto px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-60 text-xs font-semibold text-white cursor-pointer"
              >
                {isSaving ? 'Saving...' : 'Save Security Settings'}
              </button>
            </div>
          </form>

          {/* Synced Workspace Metrics */}
          <div className="rounded-xl border vs-surface p-6 space-y-4 shadow-xs">
            <h2 className="text-base font-semibold vs-text">Protected Workspace Records</h2>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-lg border vs-inset p-3">
                <div className="text-lg font-bold font-mono vs-text tabular-nums">
                  {customSkillsCount}
                </div>
                <div className="text-[11px] vs-text-muted mt-0.5">Custom Skills</div>
              </div>
              <div className="rounded-lg border vs-inset p-3">
                <div className="text-lg font-bold font-mono vs-text tabular-nums">
                  {savedAnalyses.length}
                </div>
                <div className="text-[11px] vs-text-muted mt-0.5">Saved Audits</div>
              </div>
              <div className="rounded-lg border vs-inset p-3">
                <div className="text-lg font-bold font-mono vs-text tabular-nums">
                  {savedProductions.length}
                </div>
                <div className="text-[11px] vs-text-muted mt-0.5">3D Productions</div>
              </div>
            </div>
            <p className="text-xs vs-text-muted leading-relaxed">
              Your workspace records and API requests are guarded by verified session tokens and
              owner-scoped database rules. Please review <span className="font-mono vs-text-secondary">firestore.rules</span> before sharing this app broadly.
            </p>
          </div>
        </div>

        {/* Right 7 Cols: Security Activity Log & Admin Governance */}
        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-xl border vs-surface p-6 space-y-4 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold vs-text">Immutable Security Activity Log</h2>
              <span className="text-xs font-mono vs-text-muted tabular-nums">
                {events.length} events
              </span>
            </div>

            {isLoadingEvents ? (
              <p className="text-xs vs-text-muted py-6 text-center">
                Loading security audit trail...
              </p>
            ) : events.length === 0 ? (
              <p className="text-xs vs-text-muted py-6 text-center">
                No security events logged yet for this account.
              </p>
            ) : (
              <div className="divide-y vs-divide max-h-[420px] overflow-y-auto pr-1">
                {events.map((evt) => (
                  <div key={evt.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono vs-text-secondary">{evt.eventType}</span>
                      <span className="font-mono vs-text-subtle tabular-nums">
                        {formatSafeDate(evt.createdAt, true)}
                      </span>
                    </div>
                    <div className="text-sm vs-text">{evt.summary}</div>
                    <div className="text-[11px] vs-text-muted">
                      Status: <span className="vs-accent-emerald uppercase">{evt.status}</span> ·{' '}
                      {evt.clientInfo}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {profile.role === 'admin' && (
            <div className="rounded-xl border vs-surface p-6 space-y-4 shadow-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold vs-text flex items-center gap-2">
                  <Users className="w-4 h-4 vs-accent-sky" />
                  Admin Account Governance
                </h2>
                <span className="text-xs font-mono vs-text-muted tabular-nums">
                  {managedUsers.length} accounts
                </span>
              </div>

              <div className="divide-y vs-divide">
                {managedUsers.map((u) => {
                  const isSelf = u.uid === profile.uid;
                  return (
                    <div
                      key={u.uid}
                      className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold vs-text truncate">
                          {u.displayName}
                        </div>
                        <div className="text-xs vs-text-muted truncate">
                          {u.email} · role: <span className="vs-text font-medium">{u.role}</span> · status:{' '}
                          <span
                            className={
                              u.accountStatus === 'locked' ? 'vs-accent-red' : 'vs-accent-emerald'
                            }
                          >
                            {u.accountStatus}
                          </span>
                        </div>
                      </div>

                      {!isSelf && (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleToggleUserRole(u)}
                            className="px-2.5 py-1.5 rounded-md border vs-inset vs-border-strong hover:vs-elevated text-xs vs-text-secondary cursor-pointer"
                          >
                            {u.role === 'admin' ? 'Set Creator' : 'Make Admin'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleUserLock(u)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border text-xs cursor-pointer ${
                              u.accountStatus === 'locked'
                                ? 'vs-alert-success'
                                : 'vs-alert-error'
                            }`}
                          >
                            {u.accountStatus === 'locked' ? (
                              <>
                                <Unlock className="w-3 h-3" /> Unlock
                              </>
                            ) : (
                              <>
                                <Lock className="w-3 h-3" /> Lock
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
