// Gmail API transport. OAuth credentials belong in Worker secrets, never frontend code.
const base64=s=>btoa(String.fromCharCode(...new TextEncoder().encode(s)));
// Only persist known messages. Provider responses can contain private account details.
class GmailError extends Error {}
export function deliveryError(error) {
 if (error?.uncertain) return 'Entrega incerta. Confirma nos Enviados do Gmail antes de repetir.';
 return error instanceof GmailError ? error.message : 'Falha no envio. Verifica a ligação e a configuração do Gmail.';
}

async function gmailAccessToken(env, fetcher) {
 const response = await fetcher('https://oauth2.googleapis.com/token', {
  method: 'POST',
  headers: {'Content-Type':'application/x-www-form-urlencoded'},
  body: new URLSearchParams({
   client_id: env.GMAIL_CLIENT_ID, client_secret: env.GMAIL_CLIENT_SECRET,
   refresh_token: env.GMAIL_REFRESH_TOKEN, grant_type: 'refresh_token',
  }),
 });
 const data = await response.json().catch(() => null);
 if (response.ok && data?.access_token) return data.access_token;
 if (data?.error === 'invalid_grant') throw new GmailError('A autorização do Gmail expirou ou foi revogada. Volta a autorizar o envio na conta da Furna.');
 if (['invalid_client','deleted_client','unauthorized_client'].includes(data?.error)) throw new GmailError('A Google recusou o cliente OAuth. Verifica as credenciais da aplicação.');
 throw new GmailError('Não foi possível renovar a autorização do Gmail (HTTP ' + response.status + ').');
}
export async function sendNotification(env,event,reservation,fetcher=fetch){
 if(env.EMAIL_PROVIDER!=='gmail'||!env.GMAIL_CLIENT_ID||!env.GMAIL_CLIENT_SECRET||!env.GMAIL_REFRESH_TOKEN||!env.RESTAURANT_EMAIL)throw new GmailError('A configuração do Gmail está incompleta na Cloudflare.');
 const owner=event==='pending'||event==='test',recipient=owner?env.RESTAURANT_EMAIL:reservation.email;
 if(!recipient)return {skipped:true};
 if(!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(recipient)||!/^furna\.restaurante00@gmail\.com$/.test(env.RESTAURANT_EMAIL))throw Error('Endereço inválido');
 const labels={receipt:'Pedido recebido — aguarda confirmação',test:'Teste de envio — sem reserva real',pending:'Novo pedido de reserva',approved:'Reserva confirmada',rejected:'Pedido recusado',cancelled:'Reserva cancelada',changed:'Reserva atualizada'};
 if(!labels[event])throw Error('Evento inválido');
 const text=event==='test'?'Este é um teste da ligação Gmail da Furna. Não corresponde a uma reserva real.':owner?`Há um novo pedido na Furna. Consulta o painel de gestão:\nhttps://noooanyway.github.io/Restaurante-Rex/gestao/\nReferência: ${reservation.id}`:`${labels[event]} — Furna\n${reservation.status==='pending'?'Este pedido ainda não está confirmado. Aguarde contacto do restaurante.\n':''}Data: ${reservation.date}\nHora: ${reservation.time} (Açores)\nPessoas: ${reservation.people}\nReferência: ${reservation.id}\n\nPara falar connosco, responda a este email ou ligue +351 925 204 024 (Chamada para rede móvel nacional).`;
 const accessToken=await gmailAccessToken(env,fetcher);
 const mime=[`From: Furna <${env.RESTAURANT_EMAIL}>`,`To: ${recipient}`,`Reply-To: ${env.RESTAURANT_EMAIL}`,`Subject: =?UTF-8?B?${base64('Furna — '+labels[event])}?=`,'MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',base64(text).match(/.{1,76}/g).join('\r\n')].join('\r\n');
 let response;try{response=await fetcher('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{method:'POST',headers:{Authorization:`Bearer ${accessToken}`,'Content-Type':'application/json'},body:JSON.stringify({raw:base64(mime).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')})});}catch{throw Object.assign(Error('Entrega incerta; verificar Gmail antes de reenviar'),{uncertain:true});}
 if (response.status === 403) throw new GmailError('Envio recusado (403). Verifica a Gmail API, a permissão de envio e os limites da conta.');
 if (response.status === 429) throw new GmailError('O Gmail atingiu um limite de envio. Tenta mais tarde.');
 if (!response.ok) throw Object.assign(new GmailError('O Gmail recusou o envio (HTTP ' + response.status + ').'), {uncertain:response.status>=500});
 return {skipped:false};
}
