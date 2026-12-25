'use client';

import Image from 'next/image';
import { useRef, useState } from 'react';
import { Icon } from './Icons';
import { photos } from '@/data/restaurant';

const dishes = [
  { name: 'Peixe do dia', src: '/Restaurante-Rex/images/peixe.webp', alt: 'Filete de peixe dourado com couve-flor e molho de ervas' },
  { name: 'Tataki de vaca', src: '/Restaurante-Rex/images/tataki.webp', alt: 'Tataki de vaca com citrinos e rabanetes' },
  { name: 'Paris-Brest', src: '/Restaurante-Rex/images/paris.webp', alt: 'Paris-Brest com creme e frutos secos' },
];
const collection = [dishes[1], { name: 'Do Atlântico', ...photos.sea }, dishes[0], { name: 'Da horta', ...photos.garden }, dishes[2]];

function PhotoButtons({ change }: { change: (step: number) => void }) {
  return <div className="photo-buttons">
    <button aria-label="Imagem anterior" onClick={() => change(-1)}><Icon name="prev" size={23}/></button>
    <button aria-label="Imagem seguinte" onClick={() => change(1)}><Icon name="next" size={23}/></button>
  </div>;
}

export function Hero() {
  const [active, setActive] = useState(0);
  const start = useRef<number | null>(null);
  const change = (step: number) => setActive(i => (i + step + dishes.length) % dishes.length);
  return <section className="furna-hero" aria-labelledby="restaurant-name"
    onTouchStart={e => { start.current = e.touches[0].clientX; }}
    onTouchEnd={e => {
      if (start.current !== null) {
        const distance = start.current - e.changedTouches[0].clientX;
        if (Math.abs(distance) > 70) change(Math.sign(distance));
      }
      start.current = null;
    }}>
    {dishes.map((photo, index) => <Image key={photo.src} src={photo.src} alt=""
      className={active === index ? 'is-current' : ''} fill preload={index === 0} sizes="100vw"/>)}
    <div className="furna-width veil-content">
      <div className="intro-title">
        <p className="locality"><span/>Santo António · Ilha do Pico</p>
        <h1 id="restaurant-name">Furna</h1>
        <p className="tagline">Restaurante e Esplanada</p>
        <div className="intro-actions">
          <a className="furna-btn" href="#ementa"><Icon name="menu"/>Ver ementa</a>
          <a className="furna-btn outlined" href="./reservas/"><Icon name="calendar"/>Reservar mesa</a>
        </div>
      </div>
      <div className="show-controls">
        <div className="slide-lines">{dishes.map((photo, i) => <button key={photo.name}
          aria-label={'Mostrar ' + photo.name} aria-pressed={active === i} onClick={() => setActive(i)} />)}</div>
        <span className="slide-title" aria-live="polite">{dishes[active].name}<span className="sr-only">, imagem ilustrativa</span></span>
        <PhotoButtons change={change}/>
      </div>
    </div>
  </section>;
}

export function Gallery() {
  const [index, setIndex] = useState(0);
  const modal = useRef<HTMLDialogElement>(null);
  const change = (step: number) => setIndex(i => (i + step + collection.length) % collection.length);
  const photo = collection[index];
  return <section className="show-gallery furna-width" id="galeria" aria-labelledby="photos-title">
    <div className="gallery-head"><h2 id="photos-title">Galeria</h2>
      <p>Imagens de inspiração. As ilustrações da ementa e da página inicial foram geradas com IA e não são fotografias dos pratos da Furna.</p>
    </div>
    <div className="gallery-grid">
      {collection.map((item, i) => <button key={item.src} onClick={() => { setIndex(i); modal.current?.showModal(); }}
        aria-label={'Ampliar imagem · ' + item.name}>
        <Image src={item.src} alt={item.alt} fill sizes="(max-width: 700px) 50vw, 33vw"/>
        <span><Icon name="expand"/></span>
      </button>)}
    </div>
    <dialog className="lightbox" ref={modal} aria-label="Galeria de inspiração"
      onClick={event => { if (event.target === modal.current) modal.current.close(); }}
      onKeyDown={event => { if (event.key === 'ArrowRight') change(1); if (event.key === 'ArrowLeft') change(-1); }}>
      <div className="lightbox-picture"><Image src={photo.src} fill sizes="95vw" alt={photo.alt}/></div>
      <button className="close-picture" onClick={() => modal.current?.close()} aria-label="Fechar imagem"><Icon name="close"/></button>
      <div className="photo-caption"><span aria-live="polite">{photo.name} · {index+1} / {collection.length}</span><PhotoButtons change={change}/></div>
    </dialog>
  </section>;
}
