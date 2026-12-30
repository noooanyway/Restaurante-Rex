'use client';

import type { ReactNode } from 'react';
import { LanguageProvider, useLanguage, type VisitorPageId } from './Language';
import VisitorNav from './VisitorNav';
import { VisitorFooter } from './Visit';

const destinations = {
  home: ['ementa', 'Saltar para a ementa', 'Skip to the menu'],
  reservas: ['pedido', 'Saltar para o pedido', 'Skip to the reservation form'],
  responder: ['resposta', 'Saltar para a resposta', 'Skip to the reply form'],
  privacidade: ['privacidade', 'Saltar para a informação de privacidade', 'Skip to the privacy notice'],
};
type Props = { page: VisitorPageId; children: ReactNode };

function PageContent({ page, children }: Props) {
  const { english } = useLanguage();
  const home = page === 'home';
  const [id, pt, en] = destinations[page];
  return <>
    <a className="skip-link" href={'#' + id}>{english ? en : pt}</a>
    {home ? <div id="inicio"><VisitorNav/></div> : <VisitorNav booking/>}
    <main className={home ? 'furna-home' : undefined} id={home ? undefined : id}>{children}</main>
    <VisitorFooter booking={!home}/>
  </>;
}

export default function VisitorPage(props: Props) {
  return <LanguageProvider page={props.page}><PageContent {...props}/></LanguageProvider>;
}
