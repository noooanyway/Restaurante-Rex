// Shared by the preview in Gestão and the Worker. Only public fields belong here.
const copy = {
  pt: {
    message:['Mensagem sobre a sua reserva', 'A equipa da Furna enviou uma mensagem sobre a sua visita.'],
    proposal:['Podemos sugerir outra hora?', 'Gostaríamos de propor um horário alternativo para a sua visita.'],
    receipt:['Pedido recebido', 'Recebemos o seu pedido. A reserva ainda não está confirmada. A equipa da Furna vai verificar a disponibilidade e responder.'],
    approved:['Reserva confirmada', 'A sua reserva está confirmada. Até breve na Furna!'],
    rejected:['Pedido de reserva não aceite', 'Lamentamos, mas não nos é possível aceitar a sua reserva para o horário indicado.'],
    expired:['Pedido de reserva expirado', 'O prazo para confirmar o seu pedido terminou sem confirmação. Não ficou nenhuma mesa reservada. Para verificar outra opção, fale connosco.'],
    cancelled:['Reserva cancelada', 'A sua reserva foi cancelada. Se precisar de ajuda para marcar outra visita, responda a este email.'],
    changed:['Reserva atualizada', 'Atualizámos a sua reserva. Os dados abaixo estão confirmados.'],
    pendingChange:['Pedido atualizado', 'Atualizámos o seu pedido. A reserva ainda aguarda confirmação da Furna.'],
  },
  en: {
    message:['A message about your booking', 'Our team has a message about your visit.'],
    proposal:['Could you come at a different time?', 'We would like to suggest another time for your visit.'],
    receipt:['Request received', 'We have received your request. Your table is not confirmed yet. Our team will check availability and get back to you.'],
    approved:['Booking confirmed', 'Your table is confirmed. We look forward to seeing you at Furna!'],
    rejected:['Booking request declined', 'We’re sorry, we can’t accept your request for the time shown below.'],
    expired:['Booking request expired', 'Your request expired before we could confirm it. No table has been reserved. Please contact us if you would like to explore another time.'],
    cancelled:['Booking cancelled', 'Your booking has been cancelled. If you need help arranging another visit, please reply to this email.'],
    changed:['Booking updated', 'We have updated your booking. Your new details are confirmed below.'],
    pendingChange:['Request updated', 'We have updated your request. Your table is still awaiting confirmation.'],
  },
};

/** @param {string} event
 * @param {{date:string,time:string,people:number,id:string,language?:string,status?:string,note?:string|null,suggestion?:string|null}} data
 * @param {string} [replyUrl] */
export function bookingEmail(event,data,replyUrl) {
  const en = data.language==='en';
  const key = event==='changed' && data.status==='pending'?'pendingChange':event==='message' && data.suggestion?'proposal':event;
  const [title,intro] = copy[en?'en':'pt'][key];
  const date = new Date(data.date+'T12:00:00Z').toLocaleDateString(en?'en-GB':'pt-PT',{
    dateStyle:'long',timeZone:'Atlantic/Azores',
  });
  const party = data.people===1 ? (en?'1 guest':'1 pessoa') : data.people+(en?' guests':' pessoas');
  const lines = [
    intro,
    date+' · '+data.time+(en?' (Azores time)':' (hora dos Açores)')+' · '+party,
  ];
  if (event==='message' && data.suggestion) lines.push(data.status==='pending'
    ? (en?'Your request is still pending.':'O seu pedido continua a aguardar confirmação.')
    : data.status==='approved' ? (en?'Your original booking is still confirmed.':'Mantém-se a confirmação da reserva original.')
    : (en?'There is no active booking for this request.':'Não há uma reserva ativa para este pedido.'));
  if ((event==='rejected'||event==='message') && data.suggestion) lines.push(en
    ? 'Could you join us at '+data.suggestion+' on the same day instead? Please reply and wait for confirmation. This suggestion does not hold a table.'
    : 'Seria possível vir às '+data.suggestion+' no mesmo dia? Responda e aguarde a nossa confirmação. Esta sugestão não reserva uma mesa.');
  if (data.note?.trim()) lines.push((en?'Message from Furna':'Mensagem da Furna')+'\n'+data.note.trim());
  if (event==='approved' || (event==='changed' && data.status==='approved'))
    lines.push('Furna · Ladeira de Santo António, 9940-207 Santo António, Pico');
  lines.push((en?'Reference':'Referência')+' · '+data.id);
  if (replyUrl) lines.push((en?'Reply directly to our team (one reply within 7 days)':'Responder diretamente à equipa (uma resposta no prazo de 7 dias)')+'\n'+replyUrl);
  lines.push(
    en?'Reply to this email or call +351 925 204 024 (call to a Portuguese mobile number).'
      :'Para falar connosco, responda a este email ou ligue +351 925 204 024 (Chamada para rede móvel nacional).');
  return {subject:'Furna — '+title,text:lines.join('\n\n')};
}
