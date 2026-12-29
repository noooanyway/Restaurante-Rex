'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { menu, menuEn } from '@/data/restaurant';
import { Island, Sardine } from './Engravings';
import { Icon } from './Icons';
import Telephone from './Telephone';
import './menu.css';

const fragment = (id: string) => id ? '#ementa-' + id : '#ementa';

export default function Menu() {
  const [active, setActive] = useState('');
  const [english, setEnglish] = useState(false);
  const sections = english ? menuEn : menu;
  const title = english ? 'The menu' : 'A ementa';
  const all = english ? 'All' : 'Tudo';
  const pdf = english ? 'menu-furna-en.pdf' : 'ementa-furna.pdf';

  useEffect(() => {
    function applyHash() {
      const section = menu.find(item => fragment(item.id) === location.hash);
      if (section) {
        setActive(section.id);
        document.getElementById('ementa')?.scrollIntoView();
      } else if (location.hash === '#ementa') {
        setActive('');
      }
    }
    applyHash();
    window.addEventListener('hashchange', applyHash);
    return () => window.removeEventListener('hashchange', applyHash);
  }, []);

  function choose(id: string) {
    setActive(id);
    window.history.replaceState(window.history.state, '', fragment(id));
  }

  return <section id="ementa" lang={english ? 'en' : 'pt-PT'} className="food-menu furna-width" aria-labelledby="menu-title">
    <header className="menu-masthead">
      <div className="menu-heading">
        <Sardine/>
        <h2 id="menu-title">{title}</h2>
      </div>
      <div className="menu-languages" role="group" aria-label={english ? 'Menu language' : 'Idioma da ementa'}>
        <button type="button" lang="pt-PT" aria-label="Português" aria-pressed={!english} onClick={() => setEnglish(false)}>PT</button>
        <span aria-hidden="true">/</span>
        <button type="button" lang="en" aria-label="English" aria-pressed={english} onClick={() => setEnglish(true)}>EN</button>
      </div>
      <div className="menu-actions">
        <a href={'/Restaurante-Rex/' + pdf} download aria-label={english ? 'Download menu PDF' : 'Descarregar ementa em PDF'}>
          <Icon name="download" size={18}/>PDF
        </a>
        <button type="button" onClick={() => window.print()} aria-label={english ? 'Print menu' : 'Imprimir ementa'}>
          <Icon name="print" size={19}/><span>{english ? 'Print' : 'Imprimir'}</span>
        </button>
      </div>
    </header>
    <div className="categories" role="group" aria-label={english ? 'Filter menu' : 'Filtrar ementa'}>
      {[{id:'', category:all}, ...sections].map(({id,category}) => <button key={id} type="button"
        aria-pressed={active === id} onClick={() => choose(id)}>{category}</button>)}
    </div>
    <p className="sr-only" role="status">{sections.find(item => item.id === active)?.category ?? title}</p>
    <header className="paper-heading">
      <span>{title}</span>
      <Image src="/Restaurante-Rex/images/furna-logo-escuro.png" width={803} height={661} alt="Furna · Restaurante e Esplanada" loading="eager"/>
      <span>Santo António · Pico</span>
    </header>
    <div className={active ? 'courses single-course' : 'courses'}>
      {sections.map(section => <section key={section.id}
        className={active && active !== section.id ? 'filtered-out' : undefined}>
        <h3>{section.category}</h3>
        <ul>{section.dishes.map(dish => <li key={dish.name + dish.ingredients}>
          <div><h4>{dish.name}</h4><span className="leader"/><strong>{dish.price}</strong></div>
          {dish.ingredients && <p>{dish.ingredients}</p>}
        </li>)}</ul>
      </section>)}
    </div>
    <footer className="menu-notes">
      <Island/>
      <p>{english
        ? 'For allergen information, please speak to our staff before ordering.'
        : 'Para informações sobre alergénios, fale com a equipa antes de pedir.'}</p>
      <p className="menu-phone"><Telephone english={english}/></p>
    </footer>
  </section>;
}
