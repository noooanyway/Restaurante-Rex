import Menu from '@/components/Menu';
import { Hero, Gallery } from '@/components/Showcase';
import VisitorNav from '@/components/VisitorNav';
import { VisitStrip, VisitorFooter } from '@/components/Visit';
import { Icon, Pico } from '@/components/Icons';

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
          <Pico/>
          <div><h2>À mesa na Furna</h2>
            <p>Cozinha contemporânea com ingredientes portugueses, numa sala de 48 lugares. As reservas são para o interior e ficam sujeitas a confirmação. A esplanada funciona sem reservas.</p>
          </div>
          <a className="furna-btn" href="./reservas/"><Icon name="calendar"/>Reservar mesa</a>
        </div>
      </section>
      <Gallery/>
    </main>
    <VisitorFooter/>
  </>;
}
