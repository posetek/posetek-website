import { expiryValue, grantDateBounds, type Expiry } from "../lib/playerSubscriptions";

export default function AccessExpiry({ value, onChange, disabled, group = false }: {
  value: Expiry; onChange(value: Expiry): void; disabled: boolean; group?: boolean;
}) {
  const option = (mode: Expiry["mode"], label: string) => <label>
    <input type="radio" name="grant-end" checked={value.mode === mode} onChange={() => onChange({ ...value, mode })} />{label}
  </label>;
  const dated = value.mode === "dated";
  const invalid = !!value.date && expiryValue(value) === null;
  return <fieldset className="subscription-expiry" disabled={disabled}>
    <legend>{group ? "New group expiry" : "Full access duration"}</legend>
    <div>
      {option("open", "No expiry")}
      {option("dated", "Set expiry date")}
      {group && option("end", "End now")}
      {dated && <input type="date" aria-label="Expiry date" aria-describedby="subscription-expiry-help"
        aria-invalid={invalid} required {...grantDateBounds()} value={value.date}
        onChange={event => onChange({ ...value, date: event.target.value })} />}
    </div>
    {dated && <small id="subscription-expiry-help" aria-live="polite">
      {invalid ? "Choose a valid date today or later." : "Access lasts through the chosen date in your local time zone."}
    </small>}
  </fieldset>;
}
