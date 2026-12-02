export default function D1DecisionReceipt({ byName, byUid, atMillis }: { byName?: string | null; byUid?: string | null; atMillis: number }) {
  return <>
    <small>{byName ? `By ${byName}` : byUid ? `By account ${byUid}` : 'Reviewer not recorded'}</small>
    <small><time dateTime={new Date(atMillis).toISOString()}>{new Date(atMillis).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })} UTC</time></small>
  </>;
}
