import { photos, restaurant } from '@/data/restaurant';
import PaletteSelector from './PaletteSelector';
import { Brand } from './VisitorNav';
import { Icon } from './Icons';

const maps = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('Furna Restaurante e Esplanada, ' + restaurant.address + ', Pico, Açores');
const tel = 'tel:+351925204024';

export function VisitStrip() {
  return <aside className="visit-strip" aria-label="Informações para a visita">
    <div className="furna-width">
      <a href={maps} target="_blank" rel="noreferrer">
        <Icon name="pin" size={30}/><span><strong>Localização</strong>Ladeira de Santo António, Pico</span>
      </a>
      <a href="#contactos">
        <Icon name="clock" size={30}/><span><strong>Terça a domingo</strong>12:00 – 15:00 &nbsp; · &nbsp; 19:00 – 22:00</span>
      </a>
      <a href={tel}><Icon name="phone" size={28}/><span><strong>Telefone</strong>+351 {restaurant.phone}</span></a>
    </div>
  </aside>;
}

export function VisitorFooter({ booking = false }: { booking?: boolean }) {
  return <footer className="furna-footer" id="contactos">
    <div className="furna-width">
      <div className="footer-info">
        <div><Brand href={booking ? '../#inicio' : '#inicio'}/><p>Restaurante e Esplanada</p></div>
        <div><h2>Contactos</h2><a href={tel}>+351 {restaurant.phone}</a>
          <a href={'mailto:' + restaurant.email}>{restaurant.email}</a></div>
        <div><h2>Morada</h2><address>Ladeira de Santo António<br/>9940-207 Santo António, Pico</address>
          <a className="text-link" target="_blank" rel="noreferrer" href={maps}>Abrir no mapa</a></div>
        <div><h2>Terça a domingo</h2><p>12:00 – 15:00 · 19:00 – 22:00<br/>Segunda-feira encerrado</p></div>
      </div>
      <div className="footer-base">
        <p>Instagram · Facebook <small>Em breve</small></p>
        {!booking && <details><summary>Imagens e créditos</summary><p>Imagens de pratos geradas com IA. Fotografias de ingredientes por <a href={photos.garden.url}>Toa Heftiba</a> e <a href={photos.sea.url}>Romeio Paul</a>, via Unsplash.</p></details>}
        <PaletteSelector/>
      </div>
    </div>
  </footer>;
}
