import { useCallback, useLayoutEffect, useRef } from 'react';
import { auth } from './auth';

export function useNotesSession(uid: string | null, generation: number) {
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  return useCallback(() => mounted.current &&
    uid === (auth.getUser()?.id ?? null) && generation === auth.getSessionGeneration(), [uid, generation]);
}
