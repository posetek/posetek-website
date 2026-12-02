import { auth, cloud } from '../../../lib/firebase';

export interface D1PlayerInfo { teamName: string | null; organizationName: string | null; age: number | null }
export type D1Status = 'qualifying' | 'notQualifying' | 'insufficientHistory' | 'retestDue';
export interface D1Assessment { eventId: string; atMillis: number; overall: number; axes: Record<string, number>; measurements?: Record<string, number> }
export interface D1Decision { id: string; playerId: string; playerName: string; playerInfo?: D1PlayerInfo | null; status: 'approved' | 'rejected' | 'approvalRemoved' | 'recovered'; atMillis: number; reason: string; byUid?: string | null; byName?: string | null }
export interface D1Referral {
  playerId: string;
  playerName: string;
  playerInfo?: D1PlayerInfo | null;
  evidenceVersion: string;
  evaluatedAtMillis: number;
  notes?: string;
  decisionVersion?: number;
  rejection?: { reason: string; rejectedAtMillis: number; rejectedByUid?: string | null; rejectedByName?: string | null } | null;
  current: { status: D1Status; reason: string; qualifyingCount: number; cell: string; generation: number; remainingRequirements?: string[];
    assessments: D1Assessment[]; excluded: { eventId: string; atMillis: number; reason: string }[] };
  approval: { playerName: string; endorsement: string; approvedAtMillis: number; approvedByUid?: string | null; approvedByName?: string | null; overrideReason?: string | null } | null;
}
export interface D1ArchiveItem { playerId: string; decisionVersion: number; archiveRevision: number }
export type D1DecisionRecord = Pick<D1Referral, 'playerId' | 'playerName' | 'playerInfo' | 'approval' | 'rejection' | 'decisionVersion'> & { current: Pick<D1Referral['current'], 'status' | 'qualifyingCount'>; archivedDecisionVersion: number | null; archiveRevision: number };
export interface D1Workspace { records: D1DecisionRecord[]; history: D1Decision[]; activeCount: number }
export const hasActiveD1Decision = (record: D1DecisionRecord) => !!(record.approval || record.rejection) && record.archivedDecisionVersion !== record.decisionVersion;
async function mutate(name: string, input: object) {
  const result = (await cloud.httpsCallable(name)(input)).data;
  window.dispatchEvent(new Event('d1-referrals-changed'));
  return result;
}
export type D1Filter = 'all' | 'qualifying' | 'close';
export interface D1Page { records: D1Referral[]; nextCursor: string | null }
export const D1_LABELS: Record<D1Status, string> = {
  qualifying: 'Qualifying', notQualifying: 'Not qualifying', insufficientHistory: 'Insufficient history', retestDue: 'Retest due',
};
export async function loadD1Referral(playerId: string): Promise<D1Referral> {
  return (await cloud.httpsCallable('getD1Referral')({ playerId })).data;
}
export async function loadD1Referrals(after: string | null = null, filter: D1Filter = 'all'): Promise<D1Page> {
  return (await cloud.httpsCallable('listD1Referrals')({ after, filter })).data;
}
export async function approveD1Referral(record: D1Referral, overrideReason?: string): Promise<D1Referral> {
  return mutate('approveD1Referral', { playerId: record.playerId, evidenceVersion: record.evidenceVersion, decisionVersion: record.decisionVersion ?? 0, ...(overrideReason !== undefined ? { overrideReason } : {}) });
}
export async function rejectD1Referral(record: D1Referral, reason: string): Promise<D1Referral> {
  return mutate('rejectD1Referral', { playerId: record.playerId, evidenceVersion: record.evidenceVersion, decisionVersion: record.decisionVersion ?? 0, reason });
}
export async function recoverD1Referral(record: Pick<D1Referral, 'playerId' | 'decisionVersion'>): Promise<D1Referral> {
  return mutate('recoverD1Referral', { playerId: record.playerId, decisionVersion: record.decisionVersion ?? 0 });
}
export async function loadD1ReferralHistory(playerId: string, after: string | null = null): Promise<{ records: D1Decision[]; nextCursor: string | null }> {
  return (await cloud.httpsCallable('getD1ReferralHistory')({ playerId, after })).data;
}
export async function saveD1ReferralNotes(playerId: string, notes: string, previousNotes: string): Promise<D1Referral> {
  return mutate('saveD1ReferralNotes', { playerId, notes, previousNotes });
}
export async function loadD1DecisionWorkspace(): Promise<D1Workspace> {
  return (await cloud.httpsCallable('getD1DecisionWorkspace')({})).data;
}
export async function loadD1ReferralCounts(): Promise<{ candidates: number; needsReview: number }> {
  return (await cloud.httpsCallable('getD1ReferralCounts')({})).data;
}
export async function archiveD1Decisions(items: D1ArchiveItem[], archived: boolean): Promise<{ items: D1ArchiveItem[] }> {
  return mutate('archiveD1Decisions', { items, archived });
}
export async function unapproveD1Referral(record: Pick<D1Referral, 'playerId' | 'decisionVersion'>): Promise<D1Referral> {
  return mutate('unapproveD1Referral', { playerId: record.playerId, decisionVersion: record.decisionVersion ?? 0 });
}
export const downloadD1Recommendation = (playerId: string) => download('downloadD1Recommendation', { playerId });
export const downloadAllD1Recommendations = () => download('downloadD1Recommendations', {});
async function download(name: string, input: object) {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in to download the recommendation.');
  const { data } = await cloud.httpsCallable(name)(input);
  if (auth.currentUser?.uid !== uid) throw new Error('The signed-in account changed. Please try again.');
  const url = URL.createObjectURL(new Blob([data.text], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url; link.download = data.filename || 'PoseTek-recommendation.txt';
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
