import { useEffect, useRef, useState } from 'react';
import { useAuth } from './useAuth.jsx';

export default function AuthDialog({ open, onClose }) {
  const ref = useRef(null);
  const { authenticate } = useAuth();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      await authenticate(mode, mode === 'signup' ? form : { email: form.email, password: form.password });
      onClose();
    } catch (x) { setErr(x.status === 409 ? 'That email is already registered. Try signing in.' : x.message); }
    finally { setBusy(false); }
  };

  return (
    <dialog ref={ref} className="dialog" onClose={onClose} aria-labelledby="auth-h">
      <form onSubmit={submit} className="stack">
        <h2 id="auth-h">{mode === 'login' ? 'Welcome back' : 'Join the match'}</h2>
        <div className="seg" role="group" aria-label="Sign in or sign up">
          <button type="button" aria-pressed={mode === 'login'} onClick={() => setMode('login')}>Sign in</button>
          <button type="button" aria-pressed={mode === 'signup'} onClick={() => setMode('signup')}>Sign up</button>
        </div>
        {mode === 'signup' && (
          <label>Display name<input required maxLength={50} value={form.name} onChange={set('name')} autoComplete="nickname" /></label>
        )}
        <label>Email<input type="email" required value={form.email} onChange={set('email')} autoComplete="email" /></label>
        <label>Password<input type="password" required minLength={mode === 'signup' ? 8 : 1} value={form.password} onChange={set('password')}
          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} />
          {mode === 'signup' && <small className="muted">At least 8 characters</small>}</label>
        {err && <p role="alert" className="err">{err}</p>}
        <div className="row">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
        </div>
      </form>
    </dialog>
  );
}
