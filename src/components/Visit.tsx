'use client';

import { usePublicHours } from './usePublicHours';
import { daysOpen } from '@/data/serviceHours';
import { photos, restaurant } from '@/data/restaurant';
import PaletteSelector from './PaletteSelector';
import { Brand } from './VisitorNav';
import { Icon } from './Icons';
import Telephone from './Telephone';

const maps = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('Furna Restaurante e Esplanada, ' + restaurant.address + ', Pico, Açores');

export function VisitStrip() {
  const hours=usePublicHours();
  return <aside className="visit-strip" aria-label="Informações para a visita">
    <div className="furna-width">
      <a href={maps} target="_blank" rel="noreferrer">
        <Icon name="pin" size={30}/><span><strong>Como chegar ↗</strong>Ladeira de Santo António, Pico</span>
      </a>
      <a href="#contactos">
        <Icon name="clock" size={30}/><span><strong>{hours ? daysOpen(hours) : 'Horário'}</strong>
          {hours ? <>{hours.lunchStart} – {hours.lunchEnd} &nbsp; · &nbsp; {hours.dinnerStart} – {hours.dinnerEnd}</>
            : hours===null ? 'Confirmar por telefone' : 'A consultar horários…'}</span>
      </a>
      <Telephone variant="visit"/>
    </div>
  </aside>;
}

export function VisitorFooter({ booking = false }: { booking?: boolean }) {
  const hours=usePublicHours();
  return <footer className="furna-footer" id="contactos">
    <div className="furna-width">
      <div className="footer-info">
        <div><Brand href={booking ? '../#inicio' : '#inicio'}/><p>Restaurante e Esplanada</p></div>
        <div><h2>Contactos</h2><Telephone variant="footer"/>
          <a href={'mailto:' + restaurant.email}>{restaurant.email}</a></div>
        <div><h2>Morada</h2><address>Ladeira de Santo António<br/>9940-207 Santo António, Pico</address>
          <a className="text-link" target="_blank" rel="noreferrer" href={maps}>Abrir no mapa</a></div>
        <div><h2>{hours ? daysOpen(hours) : 'Horário'}</h2><p>{hours
          ? <>Almoço · {hours.lunchStart} – {hours.lunchEnd}<br/>Jantar · {hours.dinnerStart} – {hours.dinnerEnd}<br/>Hora dos Açores</>
          : hours===null ? 'Confirme os horários por telefone.' : 'A consultar horários…'}</p></div>
      </div>
      <div className="footer-base">
        <p>Instagram · Facebook <small>Em breve</small></p>
        {!booking && <details><summary>Imagens e créditos</summary><p>Imagens de pratos meramente ilustrativas. Fotografias de ingredientes por <a href={photos.garden.url}>Toa Heftiba</a> e <a href={photos.sea.url}>Romeio Paul</a>, via Unsplash.</p></details>}
        <a className="text-link" href={booking?'../privacidade/':'./privacidade/'}>Privacidade</a>
        <PaletteSelector/>
      </div>
    </div>
  </footer>;
}
