import Menu from '@/components/Menu';
import { Hero, Gallery } from '@/components/Showcase';
import VisitorNav from '@/components/VisitorNav';
import { VisitStrip, VisitorFooter } from '@/components/Visit';
import { Icon } from '@/components/Icons';
import { Island } from '@/components/Engravings';

export default function Home() {
  return <>
    <a href="#ementa" className="skip-link">Saltar para a ementa</a>
    <div id="inicio"><VisitorNav/></div>
    <main className="furna-home">
      <Hero/>
      <VisitStrip/>
      <Menu/>
      <section id="reservas" className="table-invite">
        <div className="furna-width">
          <Island/>
          <div>
            <p className="locality"><span/>Santo António · Pico, Açores</p>
            <h2>À mesa na Furna</h2>
            <p>Em Santo António, na ilha do Pico, servimos cozinha portuguesa contemporânea. O queijo de São Jorge abre a refeição com o coscorão e volta à mesa no creme do Paris-Brest.</p>
            <p>A sala tem habitualmente 48 lugares. Aceitamos pedidos de reserva para o almoço e o jantar, sujeitos a confirmação. A esplanada funciona sem reservas.</p>
            <a className="furna-btn" href="./reservas/"><Icon name="calendar"/>Reservar na sala</a>
          </div>
        </div>
      </section>
      <Gallery/>
    </main>
    <VisitorFooter/>
  </>;
}
