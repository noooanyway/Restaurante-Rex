import { useRef } from 'react';

// A retry of the same form gets the same reference even if the response was
// lost. The comparison stays in memory only for the life of this form.
export function useBookingRequestId() {
  const previous = useRef<{payload:string; id:string} | null>(null);
  return (data:object) => {
    const payload = JSON.stringify(data);
    if (!previous.current || previous.current.payload!==payload) {
      previous.current = {payload,id:crypto.randomUUID()};
    }
    return previous.current.id;
  };
}
