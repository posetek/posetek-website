import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { ProfilePointer, StationRep } from './station-results';
import { loadProfile } from './technique-profile';

// Keep Viewer.html byte-identical to the offline viewer. Only this adapter
// knows about the authenticated page. No private JSON is placed in srcdoc,
// URLs, browser storage, analytics or a wildcard postMessage.
export function frameSource(template: string, nonce: string) {
  const policy = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'nonce-" + nonce + "'; base-uri 'none'; form-action 'none'";
  const bridge = `<script nonce="${nonce}">
    const channel = new MessageChannel();
    channel.port1.onmessage = event => {
      try {
        const { input, selected, numbers } = event.data;
        openSession(input);
        // The authenticated adapter admits exactly one player. The outer
        // portal owns roster selection and already shows that player's name.
        document.querySelector('.picker')?.remove();
        const panel = document.getElementById('viewer')?.shadowRoot;
        const reps = panel.getElementById('reps');
        for (const button of reps.querySelectorAll('button')) {
          const number = numbers[button.id.slice(1)];
          if (!number) continue;
          const drill = button.parentElement.querySelector('small').textContent;
          const label = drill + ' · Rep ' + number;
          button.textContent = String(number);
          button.title = label;
          button.setAttribute('aria-label', label);
        }
        const target = selected && panel.getElementById('n' + selected);
        if (target && !target.hidden && !target.classList.contains('active')) target.click();
        // Only the already-authorized selection crosses back to the portal.
        function reportRep() {
          const active = reps.querySelector('button.active:not([hidden])');
          if (!active) return;
          panel.getElementById('rep').textContent = active.title;
          channel.port1.postMessage(Number(active.id.slice(1)));
        }
        new MutationObserver(reportRep).observe(reps, {
          attributes: true, attributeFilter: ['aria-pressed'], subtree: true
        });
        channel.port1.postMessage('ready');
        reportRep();
      } catch { channel.port1.postMessage('unavailable'); channel.port1.close(); }
    };
    parent.postMessage('${nonce}', '*', [channel.port2]);
  </script>`;
  const embedded = `<style>@media screen {
    body > header .logo, body > header .sub, body > header #summaryNumbers,
    main > .top .avatar, main > .top #title, main > .top #band { display: none; }
    body > header .nav { justify-content: space-between; padding: 8px 14px; min-height: 0; }
    body > header .end { margin-left: 0; }
    main > .top { margin-block: 8px; padding-block: 0; }
    main > .top #meta { font-size: 14px; }
  }</style>`;
  return template.replace('</head>', embedded + '</head>').replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '<meta http-equiv="Content-Security-Policy" content="' + policy + '">')
    .replace('<script>', '<script nonce="' + nonce + '">').replace('</body>', bridge + '</body>');
}

export function reviewedAttempt(rows: StationRep[], pointer: ProfilePointer, number: unknown) {
  if (!Number.isSafeInteger(number)) return;
  return rows.find(r => r.event === pointer.event && r.profile?.player === pointer.player
    && r.profile.path === pointer.path && r.profile.generation === pointer.generation && r.profile.number === number);
}

type Props = {
  pointer: ProfilePointer; rows: StationRep[];
  selected?: number; onSelect: (attempt: StationRep) => void;
};

export default function TechniqueProfile({ pointer, rows, selected, onSelect }: Props) {
  const [initial] = useState(selected);
  const pick = useEffectEvent(onSelect);
  const frame = useRef<HTMLIFrameElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    let live = true, port: MessagePort | undefined, input: string | null = null, timeout: number | undefined;
    const nonce = crypto.randomUUID().replaceAll('-', '');
    const fail = () => { if (live) setState('unavailable'); };
    const handshake = (event: MessageEvent) => {
      if (event.source !== node.contentWindow || event.origin !== 'null' || event.data !== nonce || !event.ports[0] || !input) return;
      window.removeEventListener('message', handshake);
      port = event.ports[0];
      port.onmessage = result => {
        if (!live) return;
        if (result.data === 'ready' || result.data === 'unavailable') {
          window.clearTimeout(timeout);
          setState(result.data);
          return;
        }
        const attempt = reviewedAttempt(rows, pointer, result.data);
        if (attempt) pick(attempt);
      };
      const numbers = Object.fromEntries(rows.filter(r => r.profile?.path === pointer.path)
        .map(r => [r.profile!.number, r.repNumber]));
      port.postMessage({ input, numbers, selected: initial });
      input = null;
    };
    setState('loading');
    Promise.all([import('./Viewer.html?raw'), loadProfile(pointer, rows, () => live)])
      .then(([source, json]) => {
        if (!live || !json) { fail(); return; }
        input = json;
        window.addEventListener('message', handshake);
        timeout = window.setTimeout(fail, 15000);
        node.srcdoc = frameSource(source.default, nonce);
      }).catch(fail);
    return () => {
      live = false;
      input = null;
      port?.close();
      window.clearTimeout(timeout);
      window.removeEventListener('message', handshake);
      node.removeAttribute('srcdoc');
    };
  }, [pointer, rows, initial]);
  return <>
    {state !== 'ready' && <p className="stats-caption" role="status">{state === 'loading'
      ? 'Loading reviewed profile…' : 'Profile unavailable. Open rep details for the available measurements.'}</p>}
    <iframe ref={frame} hidden={state !== 'ready'} sandbox="allow-scripts allow-modals" allowFullScreen
      referrerPolicy="no-referrer" className="station-profile" title="Reviewed Technique profile" />
  </>;
}
