import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { METRICS, scoreAssessment } = require('../../../backend/functions/d1-consistency.js');
const dataset = require('../../../backend/functions/social-benchmarks.json');
function sampleStats(score) {
  const offsets = [-2, 1, 1, -1, 0, 2];
  return scoreAssessment(METRICS.map(([key, repType, field], i) => ({ id: `sample-${i}`, repType, resultStatus: { qualified: true },
    [field]: dataset.cells['u16|female'][key].percentiles.p50 * (field === 'totalTime' ? 100 / (score + offsets[i]) : (score + offsets[i]) / 100),
  })), 'u16|female', dataset);
}
const at = Date.UTC(2026, 10, 30);
const record = { playerId: 'synthetic-player', playerName: 'Example Athlete', evidenceVersion: 'a'.repeat(64), evaluatedAtMillis: at, approval: null, playerInfo: { teamName: 'U16 Green', organizationName: 'Valley United', age: 15 },
  current: { status: 'qualifying', reason: 'Four of five scores meet D1, including the latest, across at least 28 days.', qualifyingCount: 4, cell: 'u16|female', generation: 2,
    assessments: [0, 7, 14, 21, 28].map((day, i) => ({ eventId: `e${i}`, atMillis: at - day * 86400000, ...sampleStats(i === 2 ? 98 : 103 + i) })), excluded: [] } };
export const mock = `
  const recommendation = record => {
    const info = record.playerInfo;
    const label = value => typeof value === 'string' && value.trim() ? value.replace(/[\\r\\n]+/g, ' ').trim() : 'Not recorded';
    return record.approval.playerName + '\\n\\nTeam: ' + label(info?.teamName) + '\\nAge: ' + (info?.age == null ? 'Not recorded' : info.age + ' years') + '\\nOrganization: ' + label(info?.organizationName) + '\\n\\n' + record.approval.endorsement + '\\n' + (record.notes?.trim() ? '\\nNotes\\n' + record.notes.trim() + '\\n' : '');
  };
  const initial = ${JSON.stringify(record)};
  const state = window.__d1 = { record: structuredClone(initial), fail: false, calls: [], listDelayMillis: 0 };
  const names = ['Example Athlete', 'Amara Cole', 'Leo Martinez', 'Maya Chen', 'Noah Williams', 'Sofia Patel', 'Ethan Brooks', 'Isla Morgan', 'Lucas Reed', 'Ava Thompson', 'Oliver Kim', 'Zoe Davis'];
  state.records = names.map((name, index) => {
    const item = index ? structuredClone(initial) : state.record;
    item.playerId = index ? 'synthetic-player-' + index : initial.playerId;
    item.playerName = name;
    if (index % 4 === 2) { item.current.status = 'retestDue'; item.current.reason = 'The latest complete assessment is more than 14 days old.'; item.current.assessments.forEach(row => row.atMillis -= 16 * 86400000); }
    if (index % 4 === 3) { item.current.status = 'notQualifying'; item.current.reason = 'The latest assessment is below D1.'; Object.assign(item.current.assessments[0], ${JSON.stringify(sampleStats(96.5))}); item.current.qualifyingCount = 3; }
    if (index === 2 || index === 4) item.approval = { playerName: name, approvedByUid: 'synthetic-admin', approvedByName: 'Jordan Lee', approvedAtMillis: ${at}, endorsement: 'PoseTek recommends ' + name + ' for academy consideration and investment in their development.' };
    item.current.remainingRequirements = [];
    if (index % 4 === 3) item.current.remainingRequirements.push('Reach 100 in at least four of the latest five assessments (3 of 5 meet D1)', 'Score at least 100 on the latest complete assessment');
    if (index % 4 === 2) item.current.remainingRequirements.push('Complete a retest: the latest assessment is more than 14 days old');
    if (index === 10) {
      item.current.status = 'insufficientHistory';
      item.current.reason = 'The five assessments must span at least 28 days.';
      item.current.assessments.forEach((row, i) => row.atMillis = ${at} - i * 5 * 86400000);
      item.current.remainingRequirements = ['Extend the assessment span to at least 28 days (20 full days covered); a later complete assessment is needed'];
    }
    item.decisionHistory = [];
    item.decisionVersion = 0;
    if (item.approval) { item.decisionVersion = 1; item.decisionHistory.push({ id: '000000000001', playerId: item.playerId, playerName: name, playerInfo: item.playerInfo, status: 'approved', atMillis: item.approval.approvedAtMillis, byUid: 'synthetic-admin', byName: 'Jordan Lee', reason: '' }); }
    if (index === 5) { item.rejection = { reason: 'Complete an additional coach review of match readiness before academy referral.', rejectedByUid: 'synthetic-admin', rejectedByName: 'Jordan Lee', rejectedAtMillis: ${at} - 86400000 }; item.decisionVersion = 1; item.decisionHistory.push({ id: '000000000001', playerId: item.playerId, playerName: name, playerInfo: item.playerInfo, status: 'rejected', atMillis: item.rejection.rejectedAtMillis, byUid: 'synthetic-admin', byName: 'Jordan Lee', reason: item.rejection.reason }); }
    return item;
  });
  export const auth = { currentUser: { uid: 'synthetic-admin' }, onAuthStateChanged(fn) { queueMicrotask(() => fn(this.currentUser)); return () => {}; } };
  const activeDecision = record => !!(record.approval || record.rejection) && record.archivedDecisionVersion !== record.decisionVersion;
  export const cloud = { httpsCallable(name) { return async data => {
    state.calls.push(name);
    if (name === 'listD1Referrals' && state.listDelayMillis) await new Promise(resolve => setTimeout(resolve, state.listDelayMillis));
    if (state.fail) throw new Error('Synthetic service failure. Try again.');
    if (state.failOnce === name) { state.failOnce = null; throw new Error('Synthetic service failure. Try again.'); }
    if (name === 'getD1ReferralCounts') return { data: { candidates: state.records.filter(record => !record.approval && !record.rejection).length, needsReview: state.records.filter(record => !record.approval && !record.rejection && record.current.status === 'qualifying').length } };
    if (name === 'getD1DecisionWorkspace') return { data: { records: structuredClone(state.records.map(record => ({ ...record, archiveRevision: record.archiveRevision || 0, archivedDecisionVersion: record.archivedDecisionVersion ?? null }))), history: structuredClone(state.records.filter(record => !activeDecision(record)).flatMap(record => record.decisionHistory)), activeCount: state.records.filter(activeDecision).length } };
    if (name === 'archiveD1Decisions') {
      for (const item of data.items) {
        const record = state.records.find(row => row.playerId === item.playerId);
        if (!record || record.decisionVersion !== item.decisionVersion || (record.archiveRevision || 0) !== item.archiveRevision) throw new Error('A decision changed. Refresh before archiving or undoing.');
        if (activeDecision(record) !== data.archived) throw new Error('This decision has already moved.');
      }
      for (const item of data.items) {
        const record = state.records.find(row => row.playerId === item.playerId);
        record.archivedDecisionVersion = data.archived ? item.decisionVersion : null;
        record.archiveRevision = item.archiveRevision + 1;
      }
      return { data: { items: data.items.map(item => ({ ...item, archiveRevision: item.archiveRevision + 1 })) } };
    }
    if (name === 'downloadD1Recommendations') return { data: { filename: 'PoseTek-demo-academy-recommendations.txt', text: 'POSETEK DEMO — FICTIONAL ATHLETES\\n\\n' + state.records.filter(record => record.approval && activeDecision(record)).map(recommendation).join('\\n\\n') } };
    if (name === 'listD1Referrals') { const candidates = state.records.filter(item => !item.approval && !item.rejection).filter(item => data.filter === 'qualifying' ? item.current.status === 'qualifying' : data.filter === 'close' ? item.current.status !== 'qualifying' && item.current.assessments.length === 5 && item.current.qualifyingCount >= 3 : true); const key = item => data.filter === 'close' ? item.current.remainingRequirements.length + ':' + item.playerId : item.playerId; if (data.filter === 'close') candidates.sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0); const start = data.after ? candidates.findIndex(item => key(item) === data.after) + 1 : 0; const records = candidates.slice(start, start + 10); return { data: { records: structuredClone(records), nextCursor: start + 10 < candidates.length ? key(records.at(-1)) : null } }; }
    const record = state.records.find(item => item.playerId === data.playerId);
    if (!record) throw new Error('Sample athlete unavailable');
    if (name === 'getD1Referral' && state.pendingEvidence?.[data.playerId]) {
      record.evidenceVersion = state.pendingEvidence[data.playerId]; delete state.pendingEvidence[data.playerId];
    }
    if (name === 'getD1ReferralHistory') {
      const rows = [...record.decisionHistory].reverse();
      const start = data.after ? rows.findIndex(row => row.id === data.after) + 1 : 0;
      return { data: { records: structuredClone(rows.slice(start, start + 20)), nextCursor: start + 20 < rows.length ? rows[start + 19].id : null } };
    }
    if (name === 'recoverD1Referral') {
      if ((data.decisionVersion ?? 0) !== record.decisionVersion) throw new Error('The recommendation decision changed. Refresh history before recovering.');
      if (!record.rejection) throw new Error('This player is not rejected.');
      record.rejection = null;
      record.decisionHistory.push({ id: String(++record.decisionVersion).padStart(12, '0'), playerId: record.playerId, playerName: record.playerName, playerInfo: record.playerInfo, status: 'recovered', atMillis: Date.now(), byUid: 'synthetic-admin', byName: 'Jordan Lee', reason: 'Returned to candidates for review.' });
      window.dispatchEvent(new Event('d1-demo-change'));
    }
    if (name === 'unapproveD1Referral') {
      if ((data.decisionVersion ?? 0) !== record.decisionVersion || !record.approval) throw new Error('The approval changed. Refresh before removing it.');
      record.approval = null;
      record.decisionHistory.push({ id: String(++record.decisionVersion).padStart(12, '0'), playerId: record.playerId, playerName: record.playerName, playerInfo: record.playerInfo, status: 'approvalRemoved', atMillis: Date.now(), reason: '' });
    }
    if (name === 'saveD1ReferralNotes') {
      if (typeof data.notes !== 'string' || data.notes.length > 5000) throw new Error('Notes must be text of at most 5,000 characters.');
      if ((record.notes || '') !== data.previousNotes) throw new Error('Notes changed. Reopen the review before saving.');
      record.notes = data.notes;
    }
    if ((name === 'approveD1Referral' && !record.approval) || name === 'rejectD1Referral') {
      if (data.evidenceVersion !== (state.pendingEvidence?.[data.playerId] || record.evidenceVersion)) throw Object.assign(new Error('The evidence changed. Review the updated results before approving.'), { code: 'functions/aborted' });
      if ((data.decisionVersion ?? 0) !== record.decisionVersion) throw Object.assign(new Error('The recommendation decision changed. Refresh and review it before deciding.'), { code: 'functions/aborted' });
      const rejected = name === 'rejectD1Referral';
      if (rejected && (typeof data.reason !== 'string' || !data.reason.trim() || data.reason.length > 2000)) throw new Error('Give a rejection reason of at most 2,000 characters.');
      if (!rejected && data.overrideReason !== undefined && (typeof data.overrideReason !== 'string' || !data.overrideReason.trim() || data.overrideReason.length > 2000)) throw new Error('Give an override reason of at most 2,000 characters.');
      if (!rejected && record.current.status !== 'qualifying' && !data.overrideReason) throw new Error('This player no longer qualifies.');
      const overrideReason = !rejected && record.current.status !== 'qualifying' ? data.overrideReason.trim() : null;
      const atMillis = Date.now(), reason = rejected ? data.reason.trim() : overrideReason ? 'Manual override: ' + overrideReason : '';
      record.approval = rejected ? null : { overrideReason, playerName: record.playerName, approvedByUid: 'synthetic-admin', approvedByName: 'Jordan Lee', approvedAtMillis: atMillis, endorsement: 'PoseTek recommends ' + record.playerName + ' for academy consideration and investment in their development.' };
      record.rejection = rejected ? { reason, rejectedByUid: 'synthetic-admin', rejectedByName: 'Jordan Lee', rejectedAtMillis: atMillis } : null;
      record.decisionHistory.push({ id: String(++record.decisionVersion).padStart(12, '0'), playerId: record.playerId, playerName: record.playerName, playerInfo: record.playerInfo, status: rejected ? 'rejected' : 'approved', atMillis, byUid: 'synthetic-admin', byName: 'Jordan Lee', reason });
      window.dispatchEvent(new Event('d1-demo-change'));
    }
    if (name === 'downloadD1Recommendation') return { data: { text: recommendation(record) } };
    return { data: structuredClone(record) };
  }; } };
`;
export const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"/><title>D1 local review</title></head><body class="pt-pose pt-admin portal-body"><div id="root"></div>
<script type="module">
import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Routes, Route, Navigate, useParams } from 'react-router-dom';
import AdminWorkspace from '/src/pages/admin/views/AdminWorkspace.tsx';
import AcademyReferrals from '/src/pages/admin/views/AcademyReferrals.tsx';
import D1ReferralCard from '/src/pages/admin/views/D1ReferralCard.tsx';
import '/src/styles/pose-portal.css';
import '/src/pages/admin/admin.scss';
import '/src/pages/admin/admin-surfaces.scss';
import '/src/styles/admin-theme.scss';
import '/src/pages/admin/admin-lightning-surfaces.scss';
function AthleteReview() {
  const { playerId } = useParams();
  const record = window.__d1.records.find(item => item.playerId === playerId);
  return React.createElement(React.Fragment, {}, React.createElement('header', { className: 'admin-heading' }, React.createElement('div', {}, React.createElement('p', {}, 'Player profile · Sample data'), React.createElement('h1', {}, record?.playerName || 'Player'))), React.createElement(D1ReferralCard, { key: playerId, playerId }));
}
createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter, { initialEntries: ['/admin/academy-referrals'] },
  React.createElement(AdminWorkspace, { ready: true, preview: true, uid: 'd1-local-preview', email: 'Preview administrator', onSignOut() { location.reload(); } },
    React.createElement(Routes, {},
      React.createElement(Route, { path: '/admin/academy-referrals', element: React.createElement(AcademyReferrals) }),
      React.createElement(Route, { path: '/admin/academy-referrals/player/:playerId', element: React.createElement(AthleteReview) }),
      React.createElement(Route, { path: '*', element: React.createElement(Navigate, { to: '/admin/academy-referrals', replace: true }) })))));

</script></body></html>`;
