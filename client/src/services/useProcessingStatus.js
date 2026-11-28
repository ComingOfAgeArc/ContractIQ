import { useEffect, useRef, useState } from 'react';
import { getStatuses } from './api.js';
import { nextPollDelay } from './processingView.js';

export function useProcessingStatus(ids, onUpdate) {
  const [error, setError] = useState('');
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;
  const key = [...ids].sort().join(',');

  useEffect(() => {
    if (!key) return undefined;
    let cancelled = false;
    let timer;
    let errors = 0;
    const idList = key.split(',');

    async function poll() {
      if (cancelled) return;
      if (document.hidden) {
        timer = setTimeout(poll, nextPollDelay(0));
        return;
      }
      try {
        const { contracts, missing } = await getStatuses(idList);
        if (cancelled) return;
        errors = 0;
        setError('');
        onUpdateRef.current?.(contracts, missing);
        if (contracts.some((c) => c.processing.active)) timer = setTimeout(poll, nextPollDelay(0));
      } catch (err) {
        if (cancelled) return;
        errors++;
        setError('Lost connection to the server. Retrying…');
        timer = setTimeout(poll, nextPollDelay(errors));
      }
    }

    timer = setTimeout(poll, nextPollDelay(0));
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key]);

  return { error };
}
