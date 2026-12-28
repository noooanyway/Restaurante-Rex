'use client';

import { useRef, useState } from 'react';
import Image from 'next/image';
import { Icon } from './Icons';
import Telephone from './Telephone';

export function Brand({ href }: { href: string }) {
  return <a className="word-logo" href={href} aria-label="Furna — Início">
    <Image src="/Restaurante-Rex/images/furna.png" alt="" width={100} height={100} priority/>
  </a>;
}

export default function VisitorNav({ booking = false }: { booking?: boolean }) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const root = booking ? '../' : '';
  const close = () => setOpen(false);
  return <header className={`visitor-head ${booking ? 'on-paper' : ''} ${open ? 'is-open' : ''}`}
    onKeyDown={event => { if (event.key === 'Escape') { close(); toggle.current?.focus(); } }}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }}
    onClick={event => { if ((event.target as Element).closest('a')) close(); }}>
    <div className="furna-width">
      <Brand href={root+'#inicio'}/>
      <nav id="visitor-links" aria-label="Navegação principal">
        <a href={root+'#ementa'}>Ementa</a>
        <a href={root+'#reservas'}>O restaurante</a>
        <a href={root+'#galeria'}>Galeria</a>
        <a href={root+'#contactos'}>Contactos</a>
      </nav>
      {booking
        ? <Telephone variant="header"/>
        : <a className="furna-btn" href="./reservas/"><Icon name="calendar"/>Reservar mesa</a>}
      <button ref={toggle} className="nav-trigger" aria-label={open ? 'Fechar menu' : 'Abrir menu'}
        aria-expanded={open} aria-controls="visitor-links" onClick={event => {
          if (!open && event.detail === 0) {
            requestAnimationFrame(() => document.querySelector<HTMLAnchorElement>('#visitor-links a')?.focus());
          }
          setOpen(!open);
        }}>
        <Icon name={open ? 'close' : 'bars'} size={25}/>
      </button>
    </div>
  </header>;
}
