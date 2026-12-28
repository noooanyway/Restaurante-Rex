'use client';

import { usePublicHours } from './usePublicHours';
import { restaurant } from '@/data/restaurant';
import Telephone from './Telephone';
import styles from './Privacy.module.css';

export default function Privacy() {
  const hours=usePublicHours();
  return <article className={styles.page}>
    <a href="../reservas/">Voltar às reservas</a>
    <h1>Privacidade das reservas</h1>
    <p>A Furna – Restaurante e Esplanada, em {restaurant.address}, ilha do Pico, é responsável pelo tratamento dos dados das reservas. Pode contactar-nos pelo endereço <a href={'mailto:'+restaurant.email}>{restaurant.email}</a> ou pelo <Telephone/>.</p>
    <section>
      <h2>O que pedimos e para quê</h2>
      <p>Usamos o nome, o telemóvel, o email, a data, a hora e a composição do grupo para gerir o pedido, organizar a sala e contactar quem reserva. Precisamos destes dados para tratar de pedidos online. O tratamento tem por base as diligências pedidas antes da reserva e a prestação do serviço.</p>
      <p>A mensagem é opcional. Indique apenas o necessário para organizar a visita. Evite escrever dados de saúde ou informações pessoais de terceiros. Para dúvidas sobre alergénios, fale diretamente com a equipa.</p>
      <p>Registamos também a mesa, o estado do pedido e as alterações da equipa. Temos interesse legítimo em evitar marcações incompatíveis, resolver incidentes e proteger o acesso ao serviço. A decisão de aceitar uma reserva cabe à equipa. Os dados da reserva não são usados para publicidade.</p>
    </section>
    <section>
      <h2>Quem tem acesso</h2>
      <p>O acesso às reservas é reservado à equipa autorizada. A Cloudflare fornece a API, a base de dados e cópias de segurança. A Google fornece o serviço de correio eletrónico. O GitHub Pages serve as páginas do site. O formulário transmite o pedido diretamente à API da Furna.</p>
      <p>O acesso ao site pode implicar o tratamento de dados técnicos, como o endereço IP, pelos prestadores. Estes podem tratar dados fora do Espaço Económico Europeu. Pode pedir à Furna informações sobre os destinos e as garantias aplicáveis.</p>
    </section>
    <section>
      <h2>Quanto tempo guardamos os dados</h2>
      {hours ? <p>A limpeza diária elimina os dados da base de reservas quando tiverem passado mais de <strong>{hours.retentionDays} {hours.retentionDays===1?'dia':'dias'}</strong> desde a data marcada. Inclui os contactos, as observações, o histórico e os registos de envio associados.</p> :
        <p role="status">{hours===undefined?'A consultar o prazo atual…':'Não foi possível consultar o prazo atual de conservação. Contacte a Furna para o confirmar.'}</p>}
      <p>As cópias de recuperação têm rotação própria. As cópias diárias da Furna são conservadas por 14 dias na Cloudflare e 60 dias no computador do restaurante, com remoção após uma nova cópia verificada. O fornecedor mantém ainda um histórico técnico de recuperação. A limpeza da aplicação não abrange correspondência já enviada, cópias exportadas ou documentos de faturação.</p>
    </section>
    <section>
      <h2>Os seus direitos</h2>
      <p>Para pedir acesso, retificação ou eliminação, ou exercer os direitos de limitação, oposição e portabilidade quando aplicáveis, escreva para <a href={'mailto:'+restaurant.email}>{restaurant.email}</a>. Indique a referência do pedido, se a tiver. Podemos precisar de confirmar a sua identidade.</p>
      <p>Pode também apresentar uma reclamação à <a href="https://www.cnpd.pt/" rel="noreferrer">Comissão Nacional de Proteção de Dados</a>.</p>
    </section>
  </article>;
}
