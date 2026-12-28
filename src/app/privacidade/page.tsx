import VisitorNav from '@/components/VisitorNav';
import { VisitorFooter } from '@/components/Visit';
import Privacy from '@/components/Privacy';

export const metadata = { title: 'Privacidade das reservas' };

export default function PrivacyPage() {
  return <>
    <a className="skip-link" href="#privacidade">Saltar para a informação de privacidade</a>
    <VisitorNav booking/>
    <main id="privacidade"><Privacy/></main>
    <VisitorFooter booking/>
  </>;
}
