import { useEffect, useState } from 'react';
import { listContracts, errorMessage } from './api.js';

export function useReadyContracts() {
  const [contracts, setContracts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    listContracts()
      .then((list) => setContracts(list.filter((c) => ['embedded', 'analyzed'].includes(c.status))))
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  return { contracts, loading, error };
}
