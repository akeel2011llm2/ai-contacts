import { useEffect, useState, type FormEvent } from 'react';
import {
  api,
  type CallerIdProviderId,
  type CallerIdStatus,
  type ExternalProviderId,
} from '../lib/api';
import { toast } from '../lib/ui';
import { Icon } from './Icon';

interface Props {
  status: CallerIdStatus | null;
  initialProvider?: ExternalProviderId;
  onClose: () => void;
  onStatusChange: (status: CallerIdStatus) => void;
  onSelectProvider: (provider: CallerIdProviderId) => Promise<CallerIdStatus | null>;
}

export function CallerIdSettingsModal({
  status,
  initialProvider,
  onClose,
  onStatusChange,
  onSelectProvider,
}: Props) {
  const [active, setActive] = useState<CallerIdProviderId>(
    () => initialProvider ?? status?.selected ?? 'local',
  );
  const [touched, setTouched] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [step, setStep] = useState<'idle' | 'otp'>('idle');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [otpPhone, setOtpPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // If the modal opened before the provider list arrived, show the saved one.
  useEffect(() => {
    if (!status || touched) return;
    setActive(initialProvider ?? status.selected);
  }, [status, initialProvider, touched]);

  const data = status;
  const activeInfo = data?.providers.find((p) => p.id === active) ?? null;
  const activeExternal = active === 'benojir' || active === 'truecallerjs';
  const externalActiveInfo = activeInfo;
  const fromEnvironment = externalActiveInfo?.account === 'Environment token';

  const resetForm = () => {
    setStep('idle');
    setOtp('');
    setOtpPhone('');
    setError(null);
    setInfo(null);
  };

  const handlePick = async (id: CallerIdProviderId) => {
    if (selecting || busy) return;
    setTouched(true);
    setActive(id);
    resetForm();
    if (data && id === data.selected) return;
    setSelecting(true);
    const next = await onSelectProvider(id);
    setSelecting(false);
    if (!next) {
      setError('Could not save that identifier provider. Try again.');
      return;
    }
    setActive(next.selected);
  };

  const handleRequestOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !activeExternal) return;
    const value = phone.trim();
    if (!value) {
      setError('Enter the phone number registered with Truecaller.');
      return;
    }
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const res = await api.requestCallerIdOtp(active, value);
      if (res.alreadyLoggedIn) {
        const next = await api.callerIdStatus();
        onStatusChange(next);
        resetForm();
        setPhone('');
        toast(res.message);
        return;
      }
      setOtpPhone(value);
      setOtp('');
      setStep('otp');
      setInfo(res.message);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !activeExternal) return;
    const code = otp.trim();
    if (!code) {
      setError('Enter the OTP Truecaller sent you.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.verifyCallerIdOtp(active, code);
      onStatusChange(res.status);
      resetForm();
      setPhone('');
      toast(res.message);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    if (busy || !activeExternal) return;
    if (!window.confirm(`Disconnect ${activeInfo?.label ?? 'this provider'} from your account?`)) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const next = await api.logoutCallerId(active);
      onStatusChange(next);
      resetForm();
      setPhone('');
      toast('Truecaller account disconnected');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Caller ID settings"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal callerid-modal">
        <div className="modal__head">
          <div>
            <div className="modal__title">Caller ID</div>
            <div className="modal__sub">
              Choose which identifier looks up phone numbers. Connect your own Truecaller account
              to identify callers who are not in your contacts.
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close Caller ID settings">
            <Icon name="x" />
          </button>
        </div>

        <div className="modal__body callerid-modal__body">
          {!data ? (
            <div className="callerid-state">
              <Icon name="refresh" className="spin" /> Loading identifier providers…
            </div>
          ) : (
            <>
              <div className="callerid-provider-list" role="radiogroup" aria-label="Identifier provider">
                {data.providers.map((p) => {
                  const isActive = p.id === active;
                  const isSelected = p.id === data.selected;
                  const stateText =
                    p.id === 'local'
                      ? isSelected
                        ? 'Selected'
                        : 'Built in'
                      : p.connected
                        ? `${isSelected ? 'Selected · ' : ''}Connected`
                        : isSelected
                          ? 'Selected · Setup needed'
                          : 'Not connected';
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      className={`callerid-provider-card ${isActive ? 'is-active' : ''}`}
                      onClick={() => void handlePick(p.id)}
                      disabled={selecting || busy}
                    >
                      <span className={`callerid-provider-card__radio ${isSelected ? 'is-on' : ''}`} aria-hidden="true">
                        {isSelected && <Icon name="check" />}
                      </span>
                      <span className="callerid-provider-card__body">
                        <span className="callerid-provider-card__title">{p.label}</span>
                        <span className="callerid-provider-card__desc">{p.description}</span>
                      </span>
                      <span className="callerid-provider-card__state">{stateText}</span>
                    </button>
                  );
                })}
              </div>

              <div className="callerid-detail">
                <div className="callerid-detail__head">
                  <div>
                    <div className="callerid-detail__title">{activeInfo?.label ?? active}</div>
                    <div className="callerid-detail__text">
                      {activeInfo?.sourceUrl ? (
                        <a href={activeInfo.sourceUrl} target="_blank" rel="noreferrer">
                          {activeInfo.sourceUrl.replace(/^https?:\/\//, '')}
                        </a>
                      ) : (
                        'Built into AI Contacts — no login required.'
                      )}
                    </div>
                  </div>
                  {activeExternal && activeInfo?.connected && (
                    <span className="status-pill is-approved">Connected</span>
                  )}
                  {activeExternal && activeInfo && !activeInfo.connected && (
                    <span className="status-pill is-pending">Not connected</span>
                  )}
                </div>

                {!activeExternal && (
                  <p className="callerid-detail__text">
                    Your own saved contacts are always searched. This provider works offline and
                    needs no Truecaller account. Select a Truecaller provider above to look up
                    unknown numbers.
                  </p>
                )}

                {activeExternal && externalActiveInfo?.connected && (
                  <div className="callerid-connected">
                    <div className="callerid-connected__body">
                      <strong>
                        {fromEnvironment
                          ? 'Connected via server environment token'
                          : externalActiveInfo.account
                            ? `Account: ${externalActiveInfo.account}`
                            : 'Connected'}
                      </strong>
                      <span>
                        {fromEnvironment
                          ? 'Uses the installation token configured on the server. Remove that environment variable to disconnect it.'
                          : 'Session token saved privately to your workspace. Lookups use this connection for the selected identifier.'}
                      </span>
                    </div>
                    {!fromEnvironment && (
                      <button
                        type="button"
                        className="btn-ghost btn-sm btn-ghost--danger"
                        onClick={() => void handleLogout()}
                        disabled={busy}
                      >
                        {busy ? 'Working…' : 'Disconnect'}
                      </button>
                    )}
                  </div>
                )}

                {activeExternal && externalActiveInfo && !externalActiveInfo.connected && step === 'idle' && (
                  <form className="callerid-form" onSubmit={(e) => void handleRequestOtp(e)}>
                    <label className="callerid-field__label" htmlFor="callerid-phone">
                      Truecaller phone number
                    </label>
                    <div className="callerid-form__row">
                      <input
                        id="callerid-phone"
                        className="field"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        placeholder="+91 98765 43210"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        disabled={busy}
                      />
                      <button type="submit" className="btn-pop" disabled={busy || !phone.trim()}>
                        <Icon name="msg" /> {busy ? 'Sending…' : 'Send OTP'}
                      </button>
                    </div>
                    <p className="callerid-detail__text">
                      Include your country code. Use a phone number that is registered with
                      Truecaller; Truecaller will send a one-time code to that number; enter
                      it here to connect the provider.
                    </p>
                  </form>
                )}

                {activeExternal && externalActiveInfo && !externalActiveInfo.connected && step === 'otp' && (
                  <form className="callerid-form" onSubmit={(e) => void handleVerify(e)}>
                    {info && (
                      <div className="callout callout--info" style={{ margin: 0 }}>
                        <span className="callout__icon">
                          <Icon name="msg" />
                        </span>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div className="callout__title">OTP sent</div>
                          <p>{info}</p>
                        </div>
                      </div>
                    )}
                    <label className="callerid-field__label" htmlFor="callerid-otp">
                      One-time code sent to {otpPhone}
                    </label>
                    <div className="callerid-form__row">
                      <input
                        id="callerid-otp"
                        className="field"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        placeholder="Enter OTP"
                        maxLength={10}
                        value={otp}
                        onChange={(e) => setOtp(e.target.value.replace(/\D+/g, '').slice(0, 10))}
                        disabled={busy}
                        autoFocus
                      />
                      <button type="submit" className="btn-pop" disabled={busy || !otp.trim()}>
                        <Icon name="check" /> {busy ? 'Verifying…' : 'Verify & connect'}
                      </button>
                    </div>
                    <div>
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => {
                          setStep('idle');
                          setOtp('');
                          setInfo(null);
                          setError(null);
                        }}
                        disabled={busy}
                      >
                        Use a different number
                      </button>
                    </div>
                  </form>
                )}

                {error && (
                  <div className="callout callout--warn callerid-error" role="alert" style={{ margin: 0 }}>
                    <span className="callout__icon">
                      <Icon name="alert" />
                    </span>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="callout__title">Could not connect</div>
                      <p>{error}</p>
                    </div>
                  </div>
                )}
              </div>

              <p className="callerid-disclaimer">
                Caller ID providers use Truecaller’s unofficial mobile API or open-source clients
                built on it. They are not affiliated with Truecaller, may be rate-limited, and can
                change without notice. Your session token is stored only in your private
                workspace; OTP codes are never saved.
              </p>
            </>
          )}
        </div>

        <div className="modal__foot">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
