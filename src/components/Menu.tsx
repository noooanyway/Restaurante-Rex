'use client';

import { useState } from 'react';
import { menu } from '@/data/restaurant';

export default function Menu() {
  const [active, setActive] = useState('Tudo');
  const sections = menu.filter(s => active === 'Tudo' || active === s.category);
  return <section id="ementa" className="food-menu furna-width" aria-labelledby="menu-title">
    <h2 id="menu-title">A nossa ementa</h2>
    <div className="categories" role="group" aria-label="Filtrar ementa">
      {['Tudo', ...menu.map(s => s.category)].map(category => <button key={category}
        aria-pressed={active === category} onClick={() => setActive(category)}>{category}</button>)}
    </div>
    <p className="sr-only" role="status">{active === 'Tudo' ? 'Ementa completa' : active}</p>
    <div className={active === 'Tudo' ? 'courses' : 'single-course'}>
      {sections.map(section => <section key={section.category}>
        <h3>{section.category}</h3>
        <ul>{section.dishes.map((dish, i) => <li key={i}>
          <div><h4>{dish.name}</h4>{dish.price && <strong>{dish.price}</strong>}</div>
          {dish.ingredients && <p>{dish.ingredients.replaceAll(' | ', ' · ')}</p>}
        </li>)}</ul>
      </section>)}
    </div>
    <p className="menu-disclaimer">Para saber os preços em falta ou tirar dúvidas sobre alergénios, fale connosco pelo <a href="tel:+351925204024">925 204 024</a>.</p>
  </section>;
}
