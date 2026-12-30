'use client';

import Image from 'next/image';
import { useRef, useState, type TouchEvent } from 'react';
import { Icon } from './Icons';
import { useLanguage } from './Language';
import { photos } from '@/data/restaurant';

function featuredDishes(english: boolean) {
  return [
    {
      name: english ? 'Fish of the day' : 'Peixe do dia',
      link: '#ementa-peixe', src: '/Restaurante-Rex/images/peixe.webp',
      alt: english ? 'Golden fish fillet with cauliflower and herb sauce' : 'Filete de peixe dourado com couve-flor e molho de ervas',
    },
    {
      name: english ? 'Beef tataki' : 'Tataki de vaca',
      link: '#ementa-entradas', src: '/Restaurante-Rex/images/tataki.webp',
      alt: english ? 'Beef tataki with citrus and radishes' : 'Tataki de vaca com citrinos e rabanetes',
    },
    {
      name: 'Paris-Brest', link: '#ementa-sobremesas', src: '/Restaurante-Rex/images/paris.webp',
      alt: english ? 'Paris-Brest with cream and nuts' : 'Paris-Brest com creme e frutos secos',
    },
  ];
}

function PhotoButtons({ change }: { change: (step: number) => void }) {
  const { english } = useLanguage();
  return <div className="photo-buttons">
    <button aria-label={english ? 'Previous image' : 'Imagem anterior'} onClick={() => change(-1)}><Icon name="prev" size={23}/></button>
    <button aria-label={english ? 'Next image' : 'Imagem seguinte'} onClick={() => change(1)}><Icon name="next" size={23}/></button>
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
  const { english, href } = useLanguage();
  const dishes = featuredDishes(english);
  const [active, setActive] = useState(0);
  const change = (step: number) => setActive(i => (i + step + dishes.length) % dishes.length);
  const swipe = useSwipe(change);
  return <section className="furna-hero" aria-labelledby="restaurant-name" {...swipe}>
    {dishes.map((photo, index) => <Image key={photo.src} src={photo.src} alt={active === index ? photo.alt : ''}
      className={active === index ? 'is-current' : ''} fill preload={index === 0} sizes="100vw"/>)}
    <div className="furna-width veil-content">
      <div className="intro-title">
        <p className="locality"><span/>Santo António · Pico, {english ? 'Azores' : 'Açores'}</p>
        <h1 id="restaurant-name"><span className="sr-only">Furna · </span>{english ? 'A taste of Pico' : 'Cozinha de autor'}</h1>
        <p className="tagline">{english ? 'Contemporary Azorean cuisine' : 'com produtos dos Açores'}</p>
        <div className="intro-actions">
          <a className="furna-btn" href="#ementa">{english ? 'View menu' : 'Ver ementa'}<Icon name="arrow" size={18}/></a>
          <a className="furna-btn outlined" href={href('./reservas/')}>{english ? 'Book a table' : 'Reservar mesa'}</a>
        </div>
      </div>
      <div className="show-controls">
        <div className="slide-lines">{dishes.map((photo, i) => <button key={photo.src}
          aria-label={(english ? 'Show ' : 'Mostrar ') + photo.name} aria-pressed={active === i} onClick={() => setActive(i)} />)}</div>
        <a className="slide-title" aria-live="polite" href={dishes[active].link}
          onClick={() => { if (location.hash === dishes[active].link) document.getElementById('ementa')?.scrollIntoView(); }}>
          <span className="sr-only">{english ? 'View on menu' : 'Ver na ementa'} · </span>{dishes[active].name}<Icon name="arrow" size={18}/>
        </a>
        <PhotoButtons change={change}/>
      </div>
    </div>
  </section>;
}

export function Gallery() {
  const { english } = useLanguage();
  const [fish, tataki, pastry] = featuredDishes(english);
  const collection = [
    tataki,
    {
      src: photos.sea.src, name: english ? 'From the Atlantic' : 'Do Atlântico',
      alt: english ? 'Close-up of silvery sardines at a market' : photos.sea.alt,
    },
    fish,
    {
      src: photos.garden.src, name: english ? 'From the garden' : 'Da horta',
      alt: english ? 'An arrangement of cabbage, asparagus and potatoes' : photos.garden.alt,
    },
    pastry,
  ];
  const [index, setIndex] = useState(0);
  const modal = useRef<HTMLDialogElement>(null);
  const change = (step: number) => setIndex(i => (i + step + collection.length) % collection.length);
  const swipe = useSwipe(change);
  const photo = collection[index];
  return <section className="show-gallery furna-width" id="galeria" aria-labelledby="photos-title">
    <h2 id="photos-title" className="gallery-head">{english ? 'Gallery' : 'Galeria'}</h2>
    <div className="gallery-grid">
      {collection.map((item, i) => <button key={item.src} onClick={() => { setIndex(i); modal.current?.showModal(); }}
        aria-label={(english ? 'Enlarge image · ' : 'Ampliar imagem · ') + item.name}>
        <Image src={item.src} alt={item.alt} fill sizes="(max-width: 700px) 50vw, 33vw"/>
        <span>{item.name}<Icon name="expand"/></span>
      </button>)}
    </div>
    <dialog className="lightbox" ref={modal} aria-labelledby="photos-title"
      onClick={event => { if (event.target === modal.current) modal.current.close(); }}
      onKeyDown={event => { if (event.key === 'ArrowRight') change(1); if (event.key === 'ArrowLeft') change(-1); }}>
      <div className="lightbox-picture" {...swipe}><Image src={photo.src} fill sizes="95vw" alt={photo.alt}/></div>
      <button className="close-picture" onClick={() => modal.current?.close()} aria-label={english ? 'Close image' : 'Fechar imagem'}><Icon name="close"/></button>
      <div className="photo-caption"><span aria-live="polite">{photo.name} · {index+1} / {collection.length}</span><PhotoButtons change={change}/></div>
    </dialog>
  </section>;
}
