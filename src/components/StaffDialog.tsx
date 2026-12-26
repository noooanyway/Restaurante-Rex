import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from './Icons';

export default function StaffDialog({title, close, busy = false, children}: {
  title: string; close: () => void; busy?: boolean; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  useEffect(() => {
    ref.current?.scrollTo(0, 0);
    ref.current?.querySelector<HTMLElement>('h2')?.focus({preventScroll:true});
  }, [title]);
  return <dialog className="staff-dialog" ref={ref} aria-labelledby="staff-dialog-title"
    onCancel={event => {event.preventDefault(); if (!busy) close();}}>
    <header><h2 tabIndex={-1} id="staff-dialog-title">{title}</h2>
      <button type="button" className="icon-button" aria-label="Fechar" onClick={close} disabled={busy}><Icon name="close"/></button>
    </header>
    <div className="staff-dialog-body">{children}</div>
  </dialog>;
}
