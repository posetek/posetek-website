<script>
  import { ActionButton, Disclosure, SegmentControl, TextField } from '../../src/lib/fieldkit'

  let period = $state('week')
  let note = $state('')
  let open = $state(false)
  let changes = $state([])

  const options = [
    { value: 'week', label: 'Week' },
    { value: 'month', label: 'Month' },
  ]
</script>

<SegmentControl label="Training period" {options} bind:value={period}
  onchange={(value) => changes.push(value)} />
<TextField label="Session note" bind:value={note}
  onvaluechange={(value) => changes.push(value)} />
<Disclosure summary="Session details" description="Reviewed by staff" bind:open />
<ActionButton label="Reset view" onclick={() => { period = 'week'; note = ''; open = false }} />
<output>{JSON.stringify({ period, note, open, changes })}</output>
