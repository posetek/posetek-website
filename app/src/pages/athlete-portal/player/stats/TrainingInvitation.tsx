import { useEffect, useState } from 'react';
import type { FirebaseApp } from 'firebase/app';
import { appStoreQrImage, appStoreUrl } from '../../../landing/player-app-store';
import { watchTraining, type TrainingKind } from './training-ready';
import './training-invitation.css';

export default function TrainingInvitation({ playerId, app }: { playerId: string; app?: FirebaseApp }) {
  const [ready, setReady] = useState<{ player: string; kind: TrainingKind; app?: FirebaseApp }>();
  useEffect(() => watchTraining(playerId, kind => setReady(kind ? { player: playerId, kind, app } : undefined), app), [playerId, app]);
  return ready?.player === playerId && ready.app === app ? <TrainingInvitationView kind={ready.kind} /> : null;
}

export function TrainingInvitationView({ kind }: { kind: TrainingKind }) {
  const [qr, setQr] = useState('');
  useEffect(() => {
    if (!window.matchMedia('(min-width: 768px) and (pointer: fine)').matches) return;
    let active = true;
    void appStoreQrImage().then(image => { if (active) setQr(image); })
      .catch(() => { /* The direct link still works without a QR code. */ });
    return () => { active = false; };
  }, []);

  return <section className="v4-card training-invitation" aria-labelledby="training-invitation-title">
    <div>
      <h2 id="training-invitation-title">{kind === 'team' ? 'Follow your team program' : 'Follow your training plan'}</h2>
      <p>Sign in on your iPhone with the same email and password, then open Workouts.</p>
      <a className="primary-cta" href={appStoreUrl} target="_blank" rel="noopener noreferrer"
        aria-label="Start Training · PoseTek on the App Store">Start Training</a>
    </div>
    {qr && <img src={qr} width="116" height="116" alt="Scan with your iPhone to get PoseTek on the App Store" />}
  </section>;
}
