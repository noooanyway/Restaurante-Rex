import VisitorNav from '@/components/VisitorNav';
import { VisitorFooter } from '@/components/Visit';
import ReservationRequest from '@/components/ReservationRequest';

export const metadata = { title: 'Reservar mesa' };

export default function Reservas() {
  return <>
    <a href="#pedido" className="skip-link">Saltar para o pedido</a>
    <VisitorNav booking/>
    <main id="pedido"><ReservationRequest/></main>
    <VisitorFooter booking/>
  </>;
}
