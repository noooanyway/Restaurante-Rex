'use client';

import { useRef, useState } from 'react';
import Brand from './Brand';
import { Icon } from './Icons';
import Telephone from './Telephone';
import { useLanguage } from './Language';

export default function VisitorNav({ booking = false }: { booking?: boolean }) {
  const { english, setEnglish, href } = useLanguage();
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const root = booking ? '../' : '';
  const close = () => setOpen(false);
  const book = english ? 'Book a table' : 'Reservar mesa';
  const toggleLabel = english ? (open ? 'Close menu' : 'Open menu') : (open ? 'Fechar menu' : 'Abrir menu');
  return <header className={`visitor-head ${booking ? 'solid' : ''} ${open ? 'is-open' : ''}`}
    onKeyDown={event => { if (event.key === 'Escape') { close(); toggle.current?.focus(); } }}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }}
    onClick={event => { if ((event.target as Element).closest('a')) close(); }}>
    <div className="furna-width">
      <Brand href={href(root+'#inicio')} english={english}/>
      <nav id="visitor-links" aria-label={english ? 'Main navigation' : 'Navegação principal'}>
        <a href={href(root+'#ementa')}>{english ? 'Menu' : 'Ementa'}</a>
        <a href={href(root+'#reservas')}>{english ? 'The restaurant' : 'O restaurante'}</a>
        <a href={href(root+'#galeria')}>{english ? 'Gallery' : 'Galeria'}</a>
        <a href={href(root+'#contactos')}>{english ? 'Contact' : 'Contactos'}</a>
      </nav>
      <div className="site-languages" role="group" aria-label={english ? 'Language' : 'Idioma'}>
        <button type="button" lang="pt-PT" aria-label="Português" aria-pressed={!english} onClick={() => setEnglish(false)}>PT</button>
        <span aria-hidden="true">/</span>
        <button type="button" lang="en" aria-label="English" aria-pressed={english} onClick={() => setEnglish(true)}>EN</button>
      </div>
      {booking
        ? <Telephone variant="header"/>
        : <a className="furna-btn" href={href('./reservas/')} aria-label={book}>
          <Icon name="calendar"/><span>{book}</span><span className="compact-label">{english ? 'Book' : 'Reservar'}</span>
        </a>}
      <button ref={toggle} className="nav-trigger" aria-label={toggleLabel}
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
