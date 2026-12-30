'use client';

import { useEffect, useState } from 'react';
import { Icon } from './Icons';
import { useLanguage } from './Language';

const palettes = [
  ['vinha', 'Vinha do Pico', 'Pico vineyard'],
  ['atlantico', 'Atlântico', 'Atlantic'], ['mineral', 'Mineral', 'Mineral'],
  ['olival', 'Olival', 'Olive grove'], ['barro', 'Barro', 'Clay'],
];

export default function PaletteSelector() {
  const { english } = useLanguage();
  const label = english ? 'Colour palette' : 'Paleta de cores';
  const [selected, setSelected] = useState('vinha');

  function apply(value: string) {
    document.documentElement.dataset.palette = value;
    setSelected(value);
  }

  useEffect(() => {
    try {
      const saved = localStorage.getItem('furna-palette');
      if (saved && palettes.some(([id]) => id === saved)) apply(saved);
    } catch { /* The page is still usable with storage disabled. */ }
  }, []);

  return <div className="palette-options" role="group" aria-label={label}>
    <span>{label}</span>
    {palettes.map(([id, pt, en]) => <button data-palette={id} key={id} title={english ? en : pt} aria-label={english ? en : pt}
      aria-pressed={id === selected} onClick={() => {
        apply(id);
        try { localStorage.setItem('furna-palette', id); } catch { /* Session only. */ }
      }}><span>{id === selected && <Icon name="check" size={17}/>}</span></button>)}
  </div>;
}
