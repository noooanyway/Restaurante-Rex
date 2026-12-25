'use client';

import { useEffect, useState } from 'react';
import { Icon } from './Icons';

const palettes = [
  ['atlantico', 'Atlântico'], ['mineral', 'Mineral'], ['olival', 'Olival'], ['barro', 'Barro'],
];

export default function PaletteSelector() {
  const [selected, setSelected] = useState('atlantico');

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

  return <div className="palette-options" role="group" aria-label="Paleta de cores">
    <span>Paleta de cores</span>
    {palettes.map(([id, name]) => <button data-palette={id} key={id} title={name} aria-label={name}
      aria-pressed={id === selected} onClick={() => {
        apply(id);
        try { localStorage.setItem('furna-palette', id); } catch { /* Session only. */ }
      }}><span>{id === selected && <Icon name="check" size={17}/>}</span></button>)}
  </div>;
}
