'use client';
import { useEffect } from 'react';

export function DoneNotifier({ status }: { status: 'success' | 'fail' }) {
  useEffect(() => {
    window.parent?.postMessage({ type: 'torim:payment-method', status }, window.location.origin);
  }, [status]);
  return null;
}
