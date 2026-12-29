'use client';

import { usePublicHours } from './usePublicHours';
import { daysOpen } from '@/data/serviceHours';
import { photos, restaurant } from '@/data/restaurant';
import PaletteSelector from './PaletteSelector';
import Brand from './Brand';
import { Icon } from './Icons';
import Telephone from './Telephone';
import { Island } from './Engravings';
import { useLanguage } from './Language';

const maps = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('Furna Restaurante e Esplanada, ' + restaurant.address + ', Pico, Açores');

export function VisitStrip() {
  const hours=usePublicHours();
  const { english } = useLanguage();
  return <aside className="visit-strip" aria-label={english ? 'Plan your visit' : 'Informações para a visita'}>
    <div className="furna-width">
      <a href={maps} target="_blank" rel="noreferrer">
        <Icon name="pin" size={30}/><span><strong>{english ? 'Get directions' : 'Como chegar'} ↗</strong>Ladeira de Santo António, Pico</span>
      </a>
      <a href="#contactos">
        <Icon name="clock" size={30}/><span><strong>{hours ? daysOpen(hours, english) : english ? 'Opening hours' : 'Horário'}</strong>
          {hours ? <>{hours.lunchStart} – {hours.lunchEnd} &nbsp; · &nbsp; {hours.dinnerStart} – {hours.dinnerEnd}</>
            : hours===null ? (english ? 'Call to check opening hours' : 'Confirmar por telefone')
              : (english ? 'Checking opening hours…' : 'A consultar horários…')}</span>
      </a>
      <Telephone variant="visit"/>
    </div>
  </aside>;
}

export function RestaurantIntro() {
  const { english, href } = useLanguage();
  return <section id="reservas" className="table-invite">
    <div className="furna-width">
      <Island/>
      <div>
        <p className="locality"><span/>Santo António · Pico, {english ? 'Azores' : 'Açores'}</p>
        <h2>{english ? 'Dining at Furna' : 'À mesa na Furna'}</h2>
        {english ? <>
          <p>We serve contemporary Portuguese food in Santo António on Pico Island. Try São Jorge cheese with a crisp coscorão to start, and again in the cream filling of our Paris-Brest.</p>
          <p>Our dining room usually seats 48. We take reservation requests for lunch and dinner, subject to confirmation. The terrace is for walk-ins only.</p>
        </> : <>
          <p>Em Santo António, na ilha do Pico, servimos cozinha portuguesa contemporânea. O queijo de São Jorge abre a refeição com o coscorão e volta à mesa no creme do Paris-Brest.</p>
          <p>A sala tem habitualmente 48 lugares. Aceitamos pedidos de reserva para o almoço e o jantar, sujeitos a confirmação. A esplanada funciona sem reservas.</p>
        </>}
        <a className="furna-btn" href={href('./reservas/')}><Icon name="calendar"/>{english ? 'Book an indoor table' : 'Reservar na sala'}</a>
      </div>
    </div>
  </section>;
}

export function VisitorFooter({ booking = false }: { booking?: boolean }) {
  const hours=usePublicHours();
  const { english, href } = useLanguage();
  return <footer className="furna-footer" id="contactos">
    <div className="furna-width">
      <div className="footer-info">
        <Brand layout="footer" english={english} href={href(booking ? '../#inicio' : '#inicio')}/>
        <div><h2>{english ? 'Contact' : 'Contactos'}</h2><Telephone variant="footer"/>
          <a href={'mailto:' + restaurant.email}>{restaurant.email}</a></div>
        <div><h2>{english ? 'Address' : 'Morada'}</h2><address>Ladeira de Santo António<br/>9940-207 Santo António, Pico</address>
          <a className="text-link" target="_blank" rel="noreferrer" href={maps}>{english ? 'Open in Maps' : 'Abrir no mapa'}</a></div>
        <div><h2>{hours ? daysOpen(hours, english) : english ? 'Opening hours' : 'Horário'}</h2><p>{hours
          ? <>{english ? 'Lunch' : 'Almoço'} · {hours.lunchStart} – {hours.lunchEnd}<br/>{english ? 'Dinner' : 'Jantar'} · {hours.dinnerStart} – {hours.dinnerEnd}<br/>{english ? 'Azores time' : 'Hora dos Açores'}</>
          : hours===null ? (english ? 'Please call to check opening hours.' : 'Confirme os horários por telefone.')
            : (english ? 'Checking opening hours…' : 'A consultar horários…')}</p></div>
      </div>
      <div className="footer-base">
        <p>Instagram · Facebook <small>{english ? 'Coming soon' : 'Em breve'}</small></p>
        {!booking && <details><summary>{english ? 'Images and credits' : 'Imagens e créditos'}</summary>
          <p>{english ? 'Dish images are for illustration only. Ingredient photos by ' : 'Imagens de pratos meramente ilustrativas. Fotografias de ingredientes por '}
            <a href={photos.garden.url}>Toa Heftiba</a> {english ? 'and' : 'e'} <a href={photos.sea.url}>Romeio Paul</a>, via Unsplash.</p></details>}
        <a className="text-link" href={href(booking?'../privacidade/':'./privacidade/')}>{english ? 'Privacy' : 'Privacidade'}</a>
        <PaletteSelector/>
      </div>
    </div>
  </footer>;
}
