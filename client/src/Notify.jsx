import { useEffect, useState } from 'react';
import { api } from './api.js';

const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (c) => c.charCodeAt(0));

export default function Notify({ matchId }) {
  const [state, setState] = useState('hidden'); // hidden | off | on | denied
  const [key, setKey] = useState(null);

  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
    api('/api/push/key').then(async (r) => {
      if (!r.enabled) return;
      setKey(r.key);
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      setState(Notification.permission === 'denied' ? 'denied' : sub ? 'on' : 'off');
    }).catch(() => {});
  }, []);

  if (state === 'hidden') return null;
  const toggle = async () => {
    try {
      const reg = await navigator.serviceWorker.ready;
      if (state === 'on') { (await reg.pushManager.getSubscription())?.unsubscribe(); setState('off'); return; }
      if ((await Notification.requestPermission()) !== 'granted') { setState('denied'); return; }
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(key) });
      await api(`/api/matches/${matchId}/push`, { method: 'POST', body: sub.toJSON() });
      setState('on');
    } catch { setState('off'); }
  };
  return (
    <button className="btn ghost icon" onClick={toggle} aria-pressed={state === 'on'} disabled={state === 'denied'}
      aria-label={state === 'on' ? 'Turn off wicket alerts' : 'Get wicket alerts'} title={state === 'denied' ? 'Notifications are blocked in your browser' : 'Wicket alerts'}>
      {state === 'on' ? '🔔' : '🔕'}
    </button>
  );
}
