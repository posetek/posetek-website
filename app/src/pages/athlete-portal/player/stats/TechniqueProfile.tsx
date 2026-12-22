import { useEffect, useRef, useState } from 'react';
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
        openSession(event.data);
        channel.port1.postMessage('ready');
      } catch { channel.port1.postMessage('unavailable'); }
      channel.port1.close();
    };
    parent.postMessage('${nonce}', '*', [channel.port2]);
  </script>`;
  return template.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '<meta http-equiv="Content-Security-Policy" content="' + policy + '">')
    .replace('<script>', '<script nonce="' + nonce + '">').replace('</body>', bridge + '</body>');
}

type Props = { pointer: ProfilePointer; rows: StationRep[] };

export default function TechniqueProfile({ pointer, rows }: Props) {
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
        window.clearTimeout(timeout);
        if (live) setState(result.data === 'ready' ? 'ready' : 'unavailable');
        port?.close();
      };
      port.postMessage(input);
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
  }, [pointer, rows]);
  return <>
    {state !== 'ready' && <p className="stats-caption" role="status">{state === 'loading'
      ? 'Loading reviewed profile…' : 'Profile unavailable. Open rep details for the available measurements.'}</p>}
    <iframe ref={frame} hidden={state !== 'ready'} sandbox="allow-scripts allow-modals" allowFullScreen
      referrerPolicy="no-referrer" className="station-profile" title="Reviewed Technique profile" />
  </>;
}
