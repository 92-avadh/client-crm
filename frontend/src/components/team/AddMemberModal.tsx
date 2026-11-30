import React, { useRef, useState, useEffect } from 'react';
import { X, Camera, Copy, CheckCircle2, Sparkles, Loader2, Info, AlertCircle, MailCheck, Send, ShieldCheck } from 'lucide-react';
import { AVATAR_PRESETS } from './teamUi';
import { api } from '../../services/api';
import { useConfirm } from '../../hooks/useConfirm';
import { isDirty } from '../../hooks/isDirty';
import { RoleSelector } from './RoleSelector';

import { PermissionsSelector } from './PermissionsSelector';
import { getDefaultPermissionsForRole, CORPORATE_ROLES } from './permissionsConfig';
import { AVATAR_FORMAT_HINT } from '../../utils/fileValidation';
import { sanitizePhone, sanitizePersonName, isValidPhone, isValidEmail } from '../../utils/validation';

export interface AddMemberForm {
  name: string;
  email: string;
  phone: string;
  designation?: string;
  role: string;
  password: string;
  avatar: string;
  permissions?: string[];
}

interface Props {
  open: boolean;
  form: AddMemberForm;
  onFormChange: (patch: Partial<AddMemberForm>) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  submitting: boolean;
  createdCreds: { name: string; email: string; password: string } | null;
  onPickFile: (file: File) => void;
}

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '10px 14px', border: '1px solid var(--border)', borderRadius: 10,
  fontSize: 14, color: 'var(--text-primary)', background: 'var(--bg-subtle)',
  outline: 'none', boxSizing: 'border-box',
};

const labelStyle: React.CSSProperties = { fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' };

/** Add-member modal, including the post-create credentials panel. */
export const AddMemberModal: React.FC<Props> = ({
  open, form, onFormChange, onClose, onSubmit, submitting, createdCreds, onPickFile,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [validationError, setValidationError] = useState('');
  const [otpSentTo, setOtpSentTo] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [otpStatus, setOtpStatus] = useState('');
  const [otpError, setOtpError] = useState('');
  const { confirm, element: confirmDialog } = useConfirm();
  const baseline = useRef<AddMemberForm | null>(null);

  useEffect(() => {
    if (open) {
      baseline.current = form;
    } else {
      baseline.current = null;
      setOtpSentTo('');
      setOtpCode('');
      setVerifiedEmail('');
      setOtpCooldown(0);
      setOtpStatus('');
      setOtpError('');
      setValidationError('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = setInterval(() => {
      setOtpCooldown((s) => (s > 1 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [otpCooldown]);

  const normalizedEmail = form.email.trim().toLowerCase();
  const isEmailVerified = Boolean(normalizedEmail && verifiedEmail === normalizedEmail);
  const isOtpAwaiting = Boolean(normalizedEmail && otpSentTo === normalizedEmail && !isEmailVerified);

  const handleSendInviteOtp = async () => {
    setOtpError('');
    setOtpStatus('');
    if (!isValidEmail(form.email)) {
      setOtpError('Please enter a valid email address first.');
      return;
    }
    try {
      setSendingOtp(true);
      const res = await api.users.sendInviteOtp(normalizedEmail);
      setOtpSentTo(normalizedEmail);
      setOtpCode('');
      setOtpCooldown(res.cooldownSeconds || 60);
      setOtpStatus(`6-digit OTP sent to ${normalizedEmail}. Ask the member to share it.`);
    } catch (err: any) {
      setOtpError(err?.message || 'Could not send verification OTP.');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyInviteOtp = async () => {
    setOtpError('');
    setOtpStatus('');
    const cleanCode = otpCode.replace(/\D/g, '').trim();
    if (cleanCode.length !== 6) {
      setOtpError('Enter the 6-digit code sent to the email.');
      return;
    }
    try {
      setVerifyingOtp(true);
      await api.users.verifyInviteOtp(normalizedEmail, cleanCode);
      setVerifiedEmail(normalizedEmail);
      setOtpStatus('Email verified successfully!');
      setValidationError('');
    } catch (err: any) {
      setOtpError(err?.message || 'Invalid or expired OTP code.');
    } finally {
      setVerifyingOtp(false);
    }
  };

  // Once credentials are shown, closing is the intended action — no guard.
  const requestClose = async () => {
    if (submitting || createdCreds) { onClose(); return; }
    if (baseline.current && isDirty(form as any, baseline.current as any)) {
      const ok = await confirm({
        title: 'Discard this new member?',
        description: 'The profile details you entered have not been saved yet.',
        confirmText: 'Discard',
        destructive: true,
      });
      if (!ok) return;
    }
    onClose();
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError('');
    if (!form.name.trim()) {
      setValidationError('Full Name is required');
      return;
    }
    if (!isValidEmail(form.email)) {
      setValidationError('Please enter a valid email address (e.g. member@company.com)');
      return;
    }
    if (!isEmailVerified) {
      setValidationError('Please verify the member\'s email address via OTP before adding.');
      return;
    }
    if (form.phone && form.phone.trim()) {
      const phoneRes = isValidPhone(form.phone);
      if (!phoneRes.valid) {
        setValidationError(phoneRes.error || 'Invalid phone number format');
        return;
      }
    }
    if (!form.password || form.password.trim().length < 8) {
      setValidationError('Password must be at least 8 characters long');
      return;
    }
    onSubmit(e);
  };

  if (!open) return null;

  const copy = (value: string, key: string) => {
    navigator.clipboard?.writeText(value);
    setCopied(key);
    setTimeout(() => setCopied(null), 1800);
  };

  return (
    <>
    <div
      style={{ position: 'fixed', inset: 0, background: 'var(--overlay)', backdropFilter: 'blur(4px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}
      onClick={(e) => { if (e.target === e.currentTarget) requestClose(); }}
    >
      <div style={{ background: 'var(--bg-card)', borderRadius: 20, width: '100%', maxWidth: 620, maxHeight: '90vh', display: 'flex', flexDirection: 'column', boxShadow: '0 24px 60px rgba(0,0,0,0.2)', overflow: 'hidden' }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '20px 26px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
          <div>
            <h2 style={{ fontSize: 18, fontWeight: 900, color: 'var(--text-primary)', margin: 0 }}>
              {createdCreds ? '✅ Member Added!' : 'Add Team Member'}
            </h2>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '4px 0 0' }}>
              {createdCreds ? 'Share these login credentials with the new member' : 'Create profile & login credentials for a new team member'}
            </p>
          </div>
          <button onClick={requestClose} style={{ background: 'var(--bg-raised)', border: 'none', borderRadius: 8, width: 34, height: 34, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <X style={{ width: 16, height: 16 }} />
          </button>
        </div>

        {createdCreds ? (
          <div style={{ padding: 26, overflowY: 'auto' }}>
            <div style={{ background: 'var(--success-bg)', border: '1.5px solid var(--success-border)', borderRadius: 12, padding: '16px 20px', marginBottom: 16 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--success-text)', marginBottom: 14 }}>
                Credentials for <span style={{ color: 'var(--text-primary)' }}>{createdCreds.name}</span>
              </div>
              {[
                { label: 'Email', value: createdCreds.email, key: 'email' },
                { label: 'Password', value: createdCreds.password, key: 'pwd' },
              ].map(({ label, value, key }) => (
                <div key={key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, background: 'var(--bg-card)', borderRadius: 8, padding: '10px 14px', border: '1px solid var(--border)' }}>
                  <div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>{label}</div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)', fontFamily: 'monospace' }}>{value}</div>
                  </div>
                  <button onClick={() => copy(value, key)}
                    style={{ background: copied === key ? 'var(--success-bg)' : 'var(--bg-raised)', border: 'none', borderRadius: 8, padding: '6px 10px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600, color: copied === key ? 'var(--success-text)' : 'var(--text-primary)' }}>
                    {copied === key ? <CheckCircle2 size={13} /> : <Copy size={13} />}
                    {copied === key ? 'Copied!' : 'Copy'}
                  </button>
                </div>
              ))}
            </div>
            <div style={{ fontSize: 12, color: 'var(--warn-text)', background: 'var(--warn-bg)', border: '1px solid var(--warn-border)', borderRadius: 8, padding: '8px 12px', marginBottom: 20 }}>
              ⚠️ Save these credentials now — the password won't be shown again.
            </div>
            <button onClick={requestClose} style={{ width: '100%', padding: 12, background: 'var(--solid-btn-bg)', color: 'var(--solid-btn-text)', border: 'none', borderRadius: 10, fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleFormSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
            <div style={{ padding: '22px 26px', display: 'flex', flexDirection: 'column', gap: 16, overflowY: 'auto', flex: 1 }}>
              {validationError && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 8, background: 'var(--danger-bg, rgba(239,68,68,0.1))', border: '1px solid var(--danger-border, rgba(239,68,68,0.25))', color: 'var(--danger-text, #ef4444)', fontSize: 12, fontWeight: 600 }}>
                  <AlertCircle size={15} />
                  <span>{validationError}</span>
                </div>
              )}
              {/* Photo */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <label style={labelStyle}>
                  Profile Photo <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>(Optional)</span>
                </label>
                <div
                  onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => { e.preventDefault(); setIsDragging(false); const f = e.dataTransfer.files?.[0]; if (f) onPickFile(f); }}
                  style={{ border: isDragging ? '2px dashed var(--border-focus)' : '1.5px dashed var(--border-strong)', background: isDragging ? 'var(--bg-raised)' : 'var(--bg-subtle)', borderRadius: 14, padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 16, transition: 'all 0.15s ease' }}
                >
                  <div style={{ position: 'relative', flexShrink: 0 }}>
                    {form.avatar ? (
                      <img src={form.avatar} alt="Preview" style={{ width: 64, height: 64, borderRadius: '50%', objectFit: 'cover', border: '2px solid var(--border-focus)', boxShadow: '0 2px 6px rgba(0,0,0,0.1)', display: 'block' }} />
                    ) : (
                      <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--bg-raised)', border: '1.5px dashed var(--border-strong)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
                        <Camera style={{ width: 24, height: 24 }} />
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <button type="button" onClick={() => fileRef.current?.click()}
                      style={{ padding: '7px 14px', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', cursor: 'pointer' }}>
                      Choose file
                    </button>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Info size={11} style={{ color: 'var(--brand-green, #10b981)' }} />
                      Accepted: {AVATAR_FORMAT_HINT}
                    </span>
                  </div>
                  <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" style={{ display: 'none' }}
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) onPickFile(f); e.target.value = ''; }} />
                </div>

                {/* Presets */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>Quick picks:</span>
                  {AVATAR_PRESETS.map((url, i) => (
                    <img
                      key={i}
                      src={url}
                      alt={`Realistic Avatar ${i + 1}`}
                      onClick={() => onFormChange({ avatar: url })}
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: '50%',
                        objectFit: 'cover',
                        cursor: 'pointer',
                        border: form.avatar === url ? '2.5px solid var(--border-focus)' : '1.5px solid var(--border)',
                        boxShadow: form.avatar === url ? '0 0 0 2px rgba(56, 189, 248, 0.35)' : 'var(--shadow-xs)',
                        transform: form.avatar === url ? 'scale(1.08)' : 'scale(1)',
                        transition: 'all 0.15s ease',
                      }}
                      title={`Realistic Corporate Avatar ${i + 1}`}
                    />
                  ))}
                </div>
              </div>

              {/* Fields */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={labelStyle}>Full Name *</label>
                <input type="text" value={form.name} maxLength={80} placeholder="e.g. Sarah Jenkins" required onChange={(e) => onFormChange({ name: sanitizePersonName(e.target.value) })} style={inputStyle} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <label style={labelStyle}>Email Address *</label>
                  {isEmailVerified && (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: 11,
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: 999,
                        background: 'rgba(16, 185, 129, 0.12)',
                        color: '#059669',
                        border: '1px solid rgba(16, 185, 129, 0.28)',
                      }}
                    >
                      <MailCheck size={12} /> Verified Email
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="email"
                    value={form.email}
                    maxLength={120}
                    placeholder="e.g. sarah@company.com"
                    required
                    onChange={(e) => {
                      const nextEmail = e.target.value.trimStart();
                      onFormChange({ email: nextEmail });
                      if (nextEmail.trim().toLowerCase() !== verifiedEmail) {
                        setVerifiedEmail('');
                      }
                      if (nextEmail.trim().toLowerCase() !== otpSentTo) {
                        setOtpSentTo('');
                        setOtpCode('');
                      }
                      setOtpError('');
                      setOtpStatus('');
                    }}
                    style={{ ...inputStyle, flex: 1 }}
                  />
                  {!isEmailVerified && (
                    <button
                      type="button"
                      onClick={handleSendInviteOtp}
                      disabled={sendingOtp || otpCooldown > 0 || !isValidEmail(form.email)}
                      style={{
                        padding: '10px 14px',
                        borderRadius: 10,
                        border: '1px solid var(--border)',
                        background: isValidEmail(form.email) && otpCooldown === 0 ? 'var(--solid-btn-bg)' : 'var(--bg-raised)',
                        color: isValidEmail(form.email) && otpCooldown === 0 ? 'var(--solid-btn-text)' : 'var(--text-muted)',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: sendingOtp || otpCooldown > 0 || !isValidEmail(form.email) ? 'not-allowed' : 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        whiteSpace: 'nowrap',
                        flexShrink: 0,
                      }}
                    >
                      {sendingOtp ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                      <span>
                        {sendingOtp
                          ? 'Sending…'
                          : otpCooldown > 0
                          ? `Resend (${otpCooldown}s)`
                          : isOtpAwaiting
                          ? 'Resend OTP'
                          : 'Send OTP'}
                      </span>
                    </button>
                  )}
                </div>

                {isOtpAwaiting && (
                  <div
                    style={{
                      padding: '12px 14px',
                      borderRadius: 12,
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--border-focus, var(--border))',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <ShieldCheck size={14} style={{ color: '#2563eb' }} />
                      <span>Enter 6-digit OTP sent to {normalizedEmail}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={otpCode}
                        placeholder="000000"
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        style={{
                          ...inputStyle,
                          flex: 1,
                          fontFamily: 'monospace',
                          fontSize: 15,
                          fontWeight: 800,
                          letterSpacing: '0.28em',
                          textAlign: 'center',
                        }}
                      />
                      <button
                        type="button"
                        onClick={handleVerifyInviteOtp}
                        disabled={verifyingOtp || otpCode.length !== 6}
                        style={{
                          padding: '10px 16px',
                          borderRadius: 10,
                          border: 'none',
                          background: otpCode.length === 6 ? '#059669' : 'var(--bg-raised)',
                          color: otpCode.length === 6 ? '#ffffff' : 'var(--text-muted)',
                          fontSize: 12.5,
                          fontWeight: 700,
                          cursor: verifyingOtp || otpCode.length !== 6 ? 'not-allowed' : 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {verifyingOtp ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                        <span>{verifyingOtp ? 'Verifying…' : 'Verify OTP'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {otpStatus && (
                  <div style={{ fontSize: 11.5, fontWeight: 600, color: '#059669', display: 'flex', alignItems: 'center', gap: 5 }}>
                    <CheckCircle2 size={12} />
                    <span>{otpStatus}</span>
                  </div>
                )}
                {otpError && (
                  <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--danger-text, #ef4444)', display: 'flex', alignItems: 'center', gap: 5 }}>
                    <AlertCircle size={12} />
                    <span>{otpError}</span>
                  </div>
                )}
              </div>
              <div className="rg-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={labelStyle}>Phone (Optional)</label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={form.phone}
                    maxLength={15}
                    placeholder="9876543210"
                    onChange={(e) => {
                      const raw = sanitizePhone(e.target.value);
                      const hasPlus = raw.startsWith('+');
                      const digits = raw.replace(/\D/g, '').slice(0, hasPlus ? 12 : 10);
                      onFormChange({ phone: hasPlus ? `+${digits}` : digits });
                    }}
                    style={inputStyle}
                  />
                </div>
                <RoleSelector
                  label="Role"
                  required
                  role={form.role}
                  allowAdmin={false}
                  onChange={(newRole) => {
                    const roleLabel = CORPORATE_ROLES.find((r) => r.value === newRole)?.label || 'Team Member';
                    onFormChange({
                      role: newRole,
                      designation: roleLabel,
                      permissions: getDefaultPermissionsForRole(newRole),
                    });
                  }}
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={labelStyle}>Temporary Password *</label>
                <input type="text" value={form.password} required onChange={(e) => onFormChange({ password: e.target.value })}
                  style={{ ...inputStyle, fontFamily: 'monospace' }} />
                <span style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Sparkles style={{ width: 11, height: 11 }} /> Auto-generated — share it with the member after saving.
                </span>
              </div>

              {/* Modular Dashboard Permissions */}
              <div style={{ marginTop: 4, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
                <PermissionsSelector
                  selectedPermissions={form.permissions ?? getDefaultPermissionsForRole(form.role)}
                  onChange={(perms) => onFormChange({ permissions: perms })}
                  role={form.role}
                />
              </div>
            </div>

            {/* Footer */}
            <div style={{ padding: '16px 26px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'flex-end', gap: 10, flexShrink: 0, background: 'var(--bg-card)' }}>
              <button type="button" onClick={requestClose}
                style={{ padding: '10px 18px', background: 'var(--bg-raised)', color: 'var(--text-primary)', border: '1px solid var(--border)', borderRadius: 10, fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !isEmailVerified}
                title={!isEmailVerified ? 'Verify email via OTP before adding this member' : undefined}
                style={{
                  padding: '10px 18px',
                  background: 'var(--solid-btn-bg)',
                  color: 'var(--solid-btn-text)',
                  border: 'none',
                  borderRadius: 10,
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: submitting || !isEmailVerified ? 'not-allowed' : 'pointer',
                  opacity: submitting || !isEmailVerified ? 0.5 : 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                {submitting && <Loader2 className="animate-spin" style={{ width: 14, height: 14 }} />}
                {submitting ? 'Adding…' : isEmailVerified ? 'Add Member' : 'Verify Email First'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
    {confirmDialog}
    </>
  );
};

export default AddMemberModal;
