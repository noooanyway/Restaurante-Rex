'use client';

import { usePublicHours } from './usePublicHours';
import { restaurant } from '@/data/restaurant';
import { useLanguage } from './Language';
import Telephone from './Telephone';
import styles from './Privacy.module.css';

export default function Privacy() {
  const { english, href } = useLanguage();
  const hours = usePublicHours();
  const email = <a href={'mailto:' + restaurant.email}>{restaurant.email}</a>;
  const loading = english ? 'Checking the current retention period…' : 'A consultar o prazo atual…';
  const unavailable = english
    ? 'We could not retrieve the current retention period. Please contact Furna to confirm it.'
    : 'Não foi possível consultar o prazo atual de conservação. Contacte a Furna para o confirmar.';

  return <article className={styles.page}>
    <a href={href('../reservas/')}>{english ? 'Back to reservations' : 'Voltar às reservas'}</a>
    <h1>{english ? 'Reservation privacy notice' : 'Privacidade das reservas'}</h1>
    {english
      ? <p>Furna – Restaurante e Esplanada, at {restaurant.address}, Pico Island, is the data controller for your reservation. You can email us at {email} or call <Telephone/>.</p>
      : <p>A Furna – Restaurante e Esplanada, em {restaurant.address}, ilha do Pico, é responsável pelo tratamento dos dados das reservas. Pode contactar-nos pelo endereço {email} ou pelo <Telephone/>.</p>}
    <section>
      <h2>{english ? 'What we ask for and why' : 'O que pedimos e para quê'}</h2>
      <p>{english
        ? 'We use your name, mobile number, email address, reservation date and time, and the number of adults, children and babies in your party to manage your request, plan seating and contact you. We need these details to handle online requests. We process them to take the steps you ask us to take before a reservation and to provide the service.'
        : 'Usamos o nome, o telemóvel, o email, a data, a hora e a composição do grupo para gerir o pedido, organizar a sala e contactar quem reserva. Precisamos destes dados para tratar de pedidos online. O tratamento tem por base as diligências pedidas antes da reserva e a prestação do serviço.'}</p>
      <p>{english
        ? 'We send updates by email. Replies sent through the link in a message are stored with your reservation for the same period. If you reply by email instead, your message goes to Furna’s Gmail inbox.'
        : 'Enviamos informações sobre o pedido por email. As respostas enviadas pelo link da mensagem ficam na ficha da reserva pelo mesmo prazo. Se responder diretamente ao email, a mensagem chega à caixa do Gmail da Furna.'}</p>
      <p>{english
        ? 'The message is optional. Only include what we need to arrange your visit. Please avoid sharing health information or other people’s personal details. If you have questions about allergens, speak directly to our team.'
        : 'A mensagem é opcional. Indique apenas o necessário para organizar a visita. Evite escrever dados de saúde ou informações pessoais de terceiros. Para dúvidas sobre alergénios, fale diretamente com a equipa.'}</p>
      <p>{english
        ? 'We also record your table, the status of your request and any changes our team makes. We have a legitimate interest in preventing conflicting bookings, resolving incidents and securing access to the service. Our team decides whether to accept a reservation. We do not use reservation data for advertising.'
        : 'Registamos também a mesa, o estado do pedido e as alterações da equipa. Temos interesse legítimo em evitar marcações incompatíveis, resolver incidentes e proteger o acesso ao serviço. A decisão de aceitar uma reserva cabe à equipa. Os dados da reserva não são usados para publicidade.'}</p>
    </section>
    <section>
      <h2>{english ? 'Who has access' : 'Quem tem acesso'}</h2>
      <p>{english
        ? 'Only authorised staff can access reservations. Cloudflare provides the API, database and backups. Google provides our email service. GitHub Pages hosts the website. The form sends your request directly to Furna’s API.'
        : 'O acesso às reservas é reservado à equipa autorizada. A Cloudflare fornece a API, a base de dados e cópias de segurança. A Google fornece o serviço de correio eletrónico. O GitHub Pages serve as páginas do site. O formulário transmite o pedido diretamente à API da Furna.'}</p>
      <p>{english
        ? 'When you visit the website, these providers may process technical data such as your IP address. They may process data outside the European Economic Area. You can ask Furna where your data goes and what safeguards apply.'
        : 'O acesso ao site pode implicar o tratamento de dados técnicos, como o endereço IP, pelos prestadores. Estes podem tratar dados fora do Espaço Económico Europeu. Pode pedir à Furna informações sobre os destinos e as garantias aplicáveis.'}</p>
    </section>
    <section>
      <h2>{english ? 'How long we keep your data' : 'Quanto tempo guardamos os dados'}</h2>
      {!hours
        ? <p role="status">{hours === undefined ? loading : unavailable}</p>
        : english
          ? <p>Each day, we delete data from the reservations database for visits scheduled more than <strong>{hours.retentionDays} {hours.retentionDays === 1 ? 'day' : 'days'}</strong> ago. This includes contact details, notes, reservation history and associated message delivery logs.</p>
          : <p>A limpeza diária elimina os dados da base de reservas quando tiverem passado mais de <strong>{hours.retentionDays} {hours.retentionDays === 1 ? 'dia' : 'dias'}</strong> desde a data marcada. Inclui os contactos, as observações, o histórico e os registos de envio associados.</p>}
      <p>{english
        ? 'Backups follow a separate schedule. Furna keeps daily backups for 14 days on Cloudflare and 60 days on the restaurant’s computer. We remove old backups after verifying a new one. The provider also maintains a technical recovery history. The application’s clean-up does not cover correspondence already sent, exported copies or billing documents.'
        : 'As cópias de recuperação têm rotação própria. As cópias diárias da Furna são conservadas por 14 dias na Cloudflare e 60 dias no computador do restaurante, com remoção após uma nova cópia verificada. O fornecedor mantém ainda um histórico técnico de recuperação. A limpeza da aplicação não abrange correspondência já enviada, cópias exportadas ou documentos de faturação.'}</p>
    </section>
    <section>
      <h2>{english ? 'Your rights' : 'Os seus direitos'}</h2>
      {english
        ? <p>To request access to your data, correction or deletion, or to exercise your rights to restrict processing, object to processing or request data portability where applicable, email {email}. Please include your reservation reference if you have it. We may need to verify your identity.</p>
        : <p>Para pedir acesso, retificação ou eliminação, ou exercer os direitos de limitação, oposição e portabilidade quando aplicáveis, escreva para {email}. Indique a referência do pedido, se a tiver. Podemos precisar de confirmar a sua identidade.</p>}
      <p>{english ? 'You can also lodge a complaint with ' : 'Pode também apresentar uma reclamação à '}
        <a href="https://www.cnpd.pt/" rel="noreferrer">{english ? 'Portugal’s National Data Protection Commission (CNPD)' : 'Comissão Nacional de Proteção de Dados'}</a>.</p>
    </section>
  </article>;
}
