'use client';

import Image from 'next/image';
import { useRef, useState, type TouchEvent } from 'react';
import { Icon } from './Icons';
import { photos } from '@/data/restaurant';

const dishes = [
  { name: 'Peixe do dia', link: '#ementa-peixe', src: '/Restaurante-Rex/images/peixe.webp', alt: 'Filete de peixe dourado com couve-flor e molho de ervas' },
  { name: 'Tataki de vaca', link: '#ementa-entradas', src: '/Restaurante-Rex/images/tataki.webp', alt: 'Tataki de vaca com citrinos e rabanetes' },
  { name: 'Paris-Brest', link: '#ementa-sobremesas', src: '/Restaurante-Rex/images/paris.webp', alt: 'Paris-Brest com creme e frutos secos' },
];
const collection = [dishes[1], { name: 'Do Atlântico', ...photos.sea }, dishes[0], { name: 'Da horta', ...photos.garden }, dishes[2]];

function PhotoButtons({ change }: { change: (step: number) => void }) {
  return <div className="photo-buttons">
    <button aria-label="Imagem anterior" onClick={() => change(-1)}><Icon name="prev" size={23}/></button>
    <button aria-label="Imagem seguinte" onClick={() => change(1)}><Icon name="next" size={23}/></button>
  </div>;
}

function useSwipe(change: (step: number) => void) {
  const start = useRef<{x: number; y: number} | null>(null);
  return {
    onTouchStart(e: TouchEvent) {
      const touch = e.touches[0];
      start.current = e.touches.length === 1 ? {x: touch.clientX, y: touch.clientY} : null;
    },
    onTouchEnd(e: TouchEvent) {
      if (!start.current) return;
      const dx = start.current.x - e.changedTouches[0].clientX;
      const dy = start.current.y - e.changedTouches[0].clientY;
      if (Math.abs(dx) > Math.max(50, 1.5 * Math.abs(dy))) change(Math.sign(dx));
      start.current = null;
    },
  };
}

export function Hero() {
  const [active, setActive] = useState(0);
  const change = (step: number) => setActive(i => (i + step + dishes.length) % dishes.length);
  const swipe = useSwipe(change);
  return <section className="furna-hero" aria-labelledby="restaurant-name" {...swipe}>
    {dishes.map((photo, index) => <Image key={photo.src} src={photo.src} alt=""
      className={active === index ? 'is-current' : ''} fill preload={index === 0} sizes="100vw"/>)}
    <div className="furna-width veil-content">
      <div className="intro-title">
        <p className="locality"><span/>Santo António · Pico, Açores</p>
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
        <a className="slide-title" aria-live="polite" href={dishes[active].link}
          onClick={() => { if (location.hash === dishes[active].link) document.getElementById('ementa')?.scrollIntoView(); }}>
          <span className="sr-only">Ver na ementa · </span>{dishes[active].name}<Icon name="arrow" size={18}/>
        </a>
        <PhotoButtons change={change}/>
      </div>
    </div>
  </section>;
}

export function Gallery() {
  const [index, setIndex] = useState(0);
  const modal = useRef<HTMLDialogElement>(null);
  const change = (step: number) => setIndex(i => (i + step + collection.length) % collection.length);
  const swipe = useSwipe(change);
  const photo = collection[index];
  return <section className="show-gallery furna-width" id="galeria" aria-labelledby="photos-title">
    <h2 id="photos-title" className="gallery-head">Galeria</h2>
    <div className="gallery-grid">
      {collection.map((item, i) => <button key={item.src} onClick={() => { setIndex(i); modal.current?.showModal(); }}
        aria-label={'Ampliar imagem · ' + item.name}>
        <Image src={item.src} alt={item.alt} fill sizes="(max-width: 700px) 50vw, 33vw"/>
        <span>{item.name}<Icon name="expand"/></span>
      </button>)}
    </div>
    <dialog className="lightbox" ref={modal} aria-labelledby="photos-title"
      onClick={event => { if (event.target === modal.current) modal.current.close(); }}
      onKeyDown={event => { if (event.key === 'ArrowRight') change(1); if (event.key === 'ArrowLeft') change(-1); }}>
      <div className="lightbox-picture" {...swipe}><Image src={photo.src} fill sizes="95vw" alt={photo.alt}/></div>
      <button className="close-picture" onClick={() => modal.current?.close()} aria-label="Fechar imagem"><Icon name="close"/></button>
      <div className="photo-caption"><span aria-live="polite">{photo.name} · {index+1} / {collection.length}</span><PhotoButtons change={change}/></div>
    </dialog>
  </section>;
}
