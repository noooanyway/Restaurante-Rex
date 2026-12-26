# Voltar a ligar os emails da Furna

No teste de **25 de dezembro de 2026**, a Google recusou a autorização guardada na Cloudflare (`invalid_grant`). A autorização pode ter expirado ou ter sido revogada. **Até receberes um novo email de teste, consulta os pedidos em [Gestão](https://noooanyway.github.io/Restaurante-Rex/gestao/) e comunica as decisões por telefone ou pelo Gmail.**

## 1. Preparar a conta Google da Furna

Usa **furna.restaurante00@gmail.com** durante toda a configuração. Se também tens uma conta pessoal aberta, usa uma janela privada e entra só com a conta do restaurante.

O [modo Pessoal da Google](https://support.google.com/cloud/answer/15544987?hl=en) serve para esta ligação porque só a conta que cria o projeto vai autorizar o envio. Os clientes recebem emails sem entrar na Google. Podes manter o GitHub Pages, a Cloudflare e o Gmail. Para este modo, dispensas um domínio próprio e o Resend.

1. Abre a [configuração do modo Pessoal](https://console.cloud.google.com/auth/overview/personal). Cria um **projeto novo**. O projeto externo antigo não pode ser convertido. Podes mantê-lo intacto.
2. Escolhe **Aplicação para computador** (*Desktop app*). Se for pedido um nome, usa «Furna Reservas». Revê os termos e continua.
3. Na janela de criação do cliente OAuth, escolhe **Transferir JSON** (*Download JSON*) antes de a fechares. Guarda o ficheiro novo em **Transferências**, fora da pasta do site. Não o envies por mensagem nem o coloques no GitHub.
4. Abre a [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com). Confirma no topo que estás no **novo projeto**. Carrega em **Ativar**. Se já aparece **Gerir**, a API está ativa.

## 2. Autorizar o envio na Cloudflare

1. Abre o PowerShell no computador onde tens a pasta do site e executa estas duas linhas.

   ```powershell
   Set-Location 'C:\Users\Utilizador\Desktop\REX\furna-github'
   node cloudflare/setup-gmail.mjs
   ```

2. Quando o programa pedir o caminho, abre o Explorador de Ficheiros, clica com o botão direito no **novo JSON** e escolhe **Copiar como caminho**. No Windows 10 podes ter de manter a tecla Shift premida ao clicar.
3. Volta ao PowerShell, cola o caminho e carrega em Enter. Podes manter as aspas.
4. Abre o endereço apresentado no mesmo computador, dentro de cinco minutos. Confirma que estás em **furna.restaurante00@gmail.com** e autoriza apenas o envio de emails (`gmail.send`). Não partilhes o endereço de retorno nem os códigos.
5. Volta ao PowerShell e procura **«Autorização Gmail guardada na Cloudflare»**. Se falhar ao guardar, executa `npx wrangler login`, inicia sessão na Cloudflare da Furna e repete o comando de configuração.

## 3. Confirmar o envio automático

1. Entra em [Gestão](https://noooanyway.github.io/Restaurante-Rex/gestao/) com a chave e o código da aplicação.
2. Abre **Emails** e carrega uma vez em **Enviar email de teste**. A mensagem passa pela mesma fila das reservas, vai apenas para a Furna e não ocupa nenhuma mesa.
3. Aguarda um a dois minutos. O painel atualiza o resultado. **«O Gmail aceitou o envio»** confirma que a Google aceitou a mensagem.
4. Para confirmar a receção, procura **«Furna — Teste de envio — sem reserva real»** na caixa da Furna e no spam. Confere a data e a hora do novo teste.

Se voltares a ver uma falha de autorização, verifica se usaste o JSON do novo projeto e a conta que o criou. Em caso de **entrega incerta**, consulta primeiro **Enviados** no Gmail para evitar duplicados.

## Como acompanhar as reservas

- **Novo pedido pelo site.** A Furna recebe um aviso e o cliente recebe um comprovativo. A reserva fica pendente até ser aprovada.
- **Decisão ou alteração.** Ao aprovar, recusar, cancelar ou alterar a data, a hora ou o total de pessoas, o sistema coloca um email na fila para o cliente. Se houver várias alterações em espera, pode seguir apenas a mais recente.
- **Reserva telefónica já confirmada.** Confirma a marcação na chamada. A criação direta neste estado não envia um email inicial.
- **Pedir esclarecimento no Gmail.** O botão abre uma mensagem para escreveres e enviares manualmente. A reserva mantém o seu estado.
- **Emails por verificar.** Consulta este aviso na gestão e compara com **Enviados**. Em caso de falha, o sistema tenta enviar os avisos de reserva até cinco vezes, com dez minutos de intervalo. Os testes têm uma tentativa. Contacta diretamente os clientes que ficaram sem resposta, mesmo depois de recuperares a ligação.

## Alternativa temporária com o projeto antigo

Para recuperar o envio antes de criares o novo projeto, segue os passos 2 e 3 com o JSON antigo. Se o projeto externo continuar em **Testando**, [a Google limita a autorização a sete dias](https://support.google.com/cloud/answer/15549945?hl=en). O modo Pessoal dispensa essa renovação semanal.
