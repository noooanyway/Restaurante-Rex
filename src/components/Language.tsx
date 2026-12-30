'use client';

import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';

export type VisitorPageId = 'home' | 'reservas' | 'privacidade' | 'responder';

const titles = {
  home: ['Furna — Restaurante e Esplanada', 'Furna — Restaurant & Terrace'],
  reservas: ['Reservar mesa · Furna', 'Book a table · Furna'],
  responder: ['Responder à Furna', 'Reply to Furna'],
  privacidade: ['Privacidade das reservas · Furna', 'Reservation privacy notice · Furna'],
};
const key = 'furna-language';
const Language = createContext<{
  english: boolean;
  setEnglish: (next: boolean) => void;
  href: (path: string) => string;
} | null>(null);

export function useLanguage() {
  const context = useContext(Language);
  if (!context) throw new Error('Missing LanguageProvider');
  return context;
}

function remember(english: boolean) {
  try { localStorage.setItem(key, english ? 'en' : 'pt'); }
  catch { /* Internal links also carry the language. */ }
}

export function LanguageProvider({ page, children }: { page: VisitorPageId; children: ReactNode }) {
  const [english, update] = useState(false);

  useLayoutEffect(() => {
    function sync() {
      const requested = new URLSearchParams(location.search).get('lang');
      if (requested === 'pt' || requested === 'en') {
        update(requested === 'en');
        remember(requested === 'en');
      } else {
        try { update(localStorage.getItem(key) === 'en'); }
        catch { /* Default to Portuguese. */ }
      }
    }
    sync();
    window.addEventListener('popstate', sync);
    window.addEventListener('pageshow', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('pageshow', sync);
    };
  }, []);

  useLayoutEffect(() => {
    document.documentElement.lang = english ? 'en' : 'pt-PT';
  }, [english]);

  function setEnglish(next: boolean) {
    const url = new URL(location.href);
    url.searchParams.set('lang', next ? 'en' : 'pt');
    window.history.replaceState(window.history.state, '', url);
    remember(next);
    update(next);
  }

  function href(path: string) {
    if (path.startsWith('#')) return path;
    const [pagePath, hash] = path.split('#');
    return pagePath + (english ? '?lang=en' : '?lang=pt') + (hash ? '#' + hash : '');
  }

  return <Language.Provider value={{ english, setEnglish, href }}>
    <title>{titles[page][english ? 1 : 0]}</title>
    <meta name="description" content={english
      ? 'Restaurant and terrace in Santo António on Pico Island. Browse the menu, check opening hours and request a table in the dining room.'
      : 'Restaurante e esplanada em Santo António, na ilha do Pico. Consulte a ementa, veja os horários e peça uma reserva na sala.'}/>
    {children}
  </Language.Provider>;
}
