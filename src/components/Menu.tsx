'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { menu } from '@/data/restaurant';
import Telephone from './Telephone';
import { Icon } from './Icons';

const categories = ['Tudo', ...menu.map(section => section.category)];
const fragment = (category: string) => category === 'Tudo' ? '#ementa' : '#ementa-' + category.toLowerCase();

export default function Menu() {
  const [active, setActive] = useState('Tudo');
  useEffect(() => {
    function applyHash() {
      const category = categories.find(c => fragment(c) === location.hash);
      if (!category) return;
      setActive(category);
      if (category !== 'Tudo') document.getElementById('ementa')?.scrollIntoView();
    }
    applyHash();
    window.addEventListener('hashchange', applyHash);
    return () => window.removeEventListener('hashchange', applyHash);
  }, []);
  function choose(category: string) {
    setActive(category);
    window.history.replaceState(window.history.state, '', fragment(category));
  }
  return <section id="ementa" className="food-menu furna-width" aria-labelledby="menu-title">
    <header className="menu-masthead">
      <Image src="/Restaurante-Rex/images/furna.png" alt="" width={120} height={120}/>
      <div>
        <p className="menu-kicker">Santo António · Ilha do Pico</p>
        <h2 id="menu-title">A ementa</h2>
        <p className="menu-intro">Cozinha portuguesa, com sabores da ilha e do Atlântico.</p>
      </div>
      <span className="menu-count">{menu.reduce((count, section) => count + section.dishes.length, 0)} propostas<br/>para a mesa</span>
    </header>
    <p className="print-only menu-print-line">Furna · Restaurante e Esplanada · Santo António, Pico</p>
    <div className="categories" role="group" aria-label="Filtrar ementa">
      {categories.map(category => <button key={category}
        aria-pressed={active === category} onClick={() => choose(category)}>{category}</button>)}
    </div>
    <p className="sr-only" role="status">{active === 'Tudo' ? 'Ementa completa' : active}</p>
    <div className={active === 'Tudo' ? 'courses' : 'single-course'}>
      {menu.map(section => <section key={section.category}
        className={active !== 'Tudo' && active !== section.category ? 'filtered-out' : undefined}>
        <h3>{section.category}</h3>
        <ul>{section.dishes.map((dish, i) => <li key={i}>
          <div><h4>{dish.name}</h4>{dish.price && <strong>{dish.price}</strong>}</div>
          {dish.ingredients && <p>{dish.ingredients.replaceAll(' | ', ' · ')}</p>}
        </li>)}</ul>
      </section>)}
    </div>
    <div className="menu-notes">
      <p className="menu-disclaimer">Para informações sobre alergénios ou preços sob consulta, fale com a equipa ou ligue <Telephone/>.</p>
      <div className="menu-actions">
        <a href="/Restaurante-Rex/ementa-furna.pdf" download><Icon name="download" size={18}/>Descarregar PDF</a>
        <button type="button" onClick={() => window.print()}><Icon name="print" size={18}/>Imprimir ementa</button>
      </div>
    </div>
  </section>;
}
