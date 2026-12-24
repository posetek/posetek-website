import { useEffect, useState } from 'react';
import { db } from '../../../lib/firebase';
import { defaultDataset } from './scoring';

export function usePlayerBenchmarks(preview: boolean) {
  const [dataset, setDataset] = useState(defaultDataset);
  useEffect(() => {
    if (preview) return;
    return db.collection('benchmarks').doc('d1').onSnapshot(d => {
      const value = d.data();
      if (value?.schemaVersion === 1 && value.tier === 'd1' && value.cells && Number.isInteger(value.generation)) setDataset(old => value.generation > old.generation ? value : old);
    }, () => { /* bundled generation remains valid offline */ });
  }, [preview]);
  return dataset;
}
