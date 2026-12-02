import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { archiveD1Decisions, loadD1ReferralCounts } from '../lib/d1Referrals';
import type { D1ArchiveItem, D1DecisionRecord, D1Filter } from '../lib/d1Referrals';
import { auth } from '../../../lib/firebase';
import './d1-demo.scss';

type Selection = { view: 'decisions' | 'history'; search: string };
type Session = {
  counts?: { candidates: number; needsReview: number };
  filter: D1Filter; setFilter(value: D1Filter): void;
  selection: Selection; setSelection(value: Selection): void;
  archive(records: D1DecisionRecord[]): Promise<void>;
};
const Context = createContext<Session | null>(null);
export const useD1ReferralSession = () => useContext(Context);

export default function D1ReferralSession({ enabled, children }: { enabled: boolean; children: (count: number | undefined, notices: ReactNode) => ReactNode }) {
  const [counts, setCounts] = useState<Session['counts']>();
  const [filter, setFilter] = useState<D1Filter>('qualifying');
  const [selection, setSelection] = useState<Selection>({ view: 'decisions', search: '' });
  const [undo, setUndo] = useState<{ items: D1ArchiveItem[]; message: string } | null>(null);
  const [undoBusy, setUndoBusy] = useState(false), [error, setError] = useState('');
  const archiveBusy = useRef(false);
  useEffect(() => {
    if (!enabled) return;
    let active = true, generation = 0;
    const update = () => {
      const request = ++generation;
      loadD1ReferralCounts().then(value => { if (active && request === generation) setCounts(value); })
        .catch(() => { if (active && request === generation) setCounts(undefined); });
    };
    update();
    window.addEventListener('d1-referrals-changed', update);
    const timer = window.setInterval(update, 60000);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('d1-referrals-changed', update); };
  }, [enabled]);
  useEffect(() => {
    if (!undo || undoBusy) return;
    const timer = window.setTimeout(() => setUndo(null), 8000);
    return () => window.clearTimeout(timer);
  }, [undo, undoBusy]);
  async function archive(records: D1DecisionRecord[]) {
    if (archiveBusy.current) throw new Error('An archive action is already running.');
    archiveBusy.current = true; setError('');
    const completed: D1ArchiveItem[] = [];
    const uid = auth.currentUser?.uid;
    try {
      for (let start = 0; start < records.length; start += 100) {
        if (!uid || auth.currentUser?.uid !== uid) throw new Error('The signed-in account changed. Reload the workspace.');
        const items = records.slice(start, start + 100).map(record => ({ playerId: record.playerId, decisionVersion: record.decisionVersion ?? 0, archiveRevision: record.archiveRevision }));
        completed.push(...(await archiveD1Decisions(items, true)).items);
      }
    } finally {
      archiveBusy.current = false;
      if (completed.length) setUndo({ items: completed, message: completed.length === 1 ? `${records[0].playerName} archived.` : `${completed.length} athletes archived.` });
    }
  }
  async function undoArchive() {
    if (!undo || undoBusy) return;
    setUndoBusy(true); setError('');
    const uid = auth.currentUser?.uid;
    try {
      for (let start = 0; start < undo.items.length; start += 100) {
        if (!uid || auth.currentUser?.uid !== uid) throw new Error('The signed-in account changed. Reload the workspace.');
        await archiveD1Decisions(undo.items.slice(start, start + 100), false);
      }
    }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Some decisions could not be restored. Refresh the workspace.'); }
    finally { setUndoBusy(false); setUndo(null); }
  }
  return <Context.Provider value={{ counts, filter, setFilter, selection, setSelection, archive }}>
    {children(counts?.needsReview, <>
    {undo && <div className="demo-archive-toast"><span role="status">{undo.message}</span><button className="quiet-button" disabled={undoBusy} onClick={() => void undoArchive()}>{undoBusy ? 'Undoing…' : 'Undo'}</button></div>}
    {error && <div className="demo-archive-toast"><span role="alert">{error}</span><button className="quiet-button" onClick={() => setError('')}>Dismiss</button></div>}
    </>)}
  </Context.Provider>;
}
