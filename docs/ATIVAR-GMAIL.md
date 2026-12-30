# Voltar a ligar os emails da Furna

A Furna usa o Gmail em `furna.restaurante00@gmail.com` para enviar mensagens. Só a conta do restaurante autoriza o acesso. O Ruben e a equipa entram na [Gestão](https://noooanyway.github.io/Restaurante-Rex/gestao/) com o próprio acesso.

**Até receberes um novo email de teste, comunica as decisões por telefone ou pelo Gmail.** Uma autorização antiga falhou com `invalid_grant`. Uma nova autorização só se aplica às mensagens ainda em fila e às que forem criadas a seguir.

## 1. Preparar o projeto Furna Reservas

1. Em [Google Auth Platform](https://console.cloud.google.com/auth/overview), confirma a conta **furna.restaurante00@gmail.com** e o projeto **Furna Reservas**. Deixa o antigo **My First Project** intacto.
2. Confirma que a [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com) está ativa.
3. Em **Público-alvo → Usuários de teste → Add users**, adiciona `furna.restaurante00@gmail.com` e guarda. Os clientes do restaurante não são utilizadores da aplicação Google.
4. Em **Acesso a dados → Adicionar ou remover escopos**, seleciona apenas `https://www.googleapis.com/auth/gmail.send`. Clica em **Atualizar** e depois em **Salvar**. O formulário de resposta funciona sem permissão para ler a caixa de correio.
5. Em **Clientes → Criar cliente**, escolhe **Aplicativo para computador**, dá-lhe o nome «Furna Reservas — Envio» e cria. Descarrega o JSON de imediato para Transferências. Nunca o coloques no GitHub ou no chat.

**Limite do teste.** [A Google indica](https://support.google.com/cloud/answer/15549945?hl=en) que a autorização externa em teste com este âmbito expira em sete dias. Antes de usar o serviço de forma contínua, conclui a passagem do projeto a produção e volta a autorizar. Em alternativa, se só a conta da Furna autorizar o Gmail, a [configuração em modo pessoal](https://support.google.com/cloud/answer/15544987?hl=en) evita a expiração semanal. Exige um projeto pessoal separado criado pela conta da Furna, com a Gmail API ativa e um cliente de computador.

## 2. Autorizar o envio na Cloudflare

1. Abre o PowerShell no computador onde tens a pasta do site e executa estas duas linhas.

   ```powershell
   Set-Location 'C:\Users\Utilizador\Desktop\REX\furna-github'
   node cloudflare/setup-gmail.mjs
   ```

2. Quando o programa pedir o caminho, abre o Explorador de Ficheiros, clica com o botão direito no **novo JSON** e escolhe **Copiar como caminho**. No Windows 10 podes ter de manter a tecla Shift premida ao clicar.
3. Volta ao PowerShell, cola o caminho e carrega em Enter. Podes manter as aspas.
4. Abre o endereço apresentado no mesmo computador, dentro de cinco minutos. Confirma que estás em **furna.restaurante00@gmail.com** e autoriza apenas o envio de emails (`gmail.send`). Não partilhes o endereço de retorno nem os códigos.
5. Volta ao PowerShell. O programa volta a consultar a fila. Se houver mensagens pendentes, prime Enter para parar e verificar as reservas antes de repetir. Escreve `ATIVAR` só se estiveres de acordo com o envio das mensagens em fila.
6. Procura **«Autorização Gmail guardada na Cloudflare»**. Se falhar ao guardar, executa `npx wrangler login`, inicia sessão na Cloudflare da Furna e repete o comando de configuração.

## 3. Confirmar o envio automático

1. Entra em [Gestão](https://noooanyway.github.io/Restaurante-Rex/gestao/) como administrador técnico. Usa o dispositivo ou a chave e o código da aplicação.
2. Abre **Emails** e carrega uma vez em **Enviar email de teste**. A mensagem passa pela mesma fila das reservas, vai apenas para a Furna e não ocupa nenhuma mesa.
3. Aguarda um a dois minutos. O painel atualiza o resultado. **«O Gmail aceitou o envio»** confirma que a Google aceitou a mensagem.
4. Para confirmar a receção, procura **«Furna — Teste de envio — sem reserva real»** na caixa da Furna e no spam. Confere a data e a hora do novo teste.

Se voltares a ver uma falha de autorização, verifica se usaste o JSON do novo projeto e a conta que o criou. Em caso de **entrega incerta**, consulta primeiro **Enviados** no Gmail para evitar duplicados.

## Como acompanhar as reservas

Na ficha do pedido, escolhe **Aprovar pedido**, **Recusar** ou **Cancelar reserva**. Confirma o endereço e o idioma. Podes acrescentar 500 caracteres ao texto automático, enviados tal como os escreves. **Ver mensagem ao cliente** mostra os dados do pedido e o texto antes da confirmação. As notas internas ficam na gestão.

- **Propor outra hora ou escrever** permite negociar o horário sem fechar o pedido. A proposta não bloqueia a nova hora e o prazo de decisão continua a contar. Para uma mudança de dia, combina a data por escrito e usa **Data, hora e grupo**.
- **Por contactar** inclui as respostas enviadas pelo link de uso único de cada email, válido durante sete dias. A ficha mostra a conversa. Se o cliente concordar, usa **Rever horário**, verifica se ainda há mesa e guarda a alteração. Se o pedido estava pendente, aprova-o a seguir. Marca a resposta como tratada.
- **Responder ao cliente** envia outro email pela gestão. Se o cliente usar o botão Responder do seu programa de email, a resposta chega à caixa do Gmail da Furna. A gestão não lê a caixa de entrada.
- **Avisos automáticos** incluem receção, confirmação, recusa, cancelamento, expiração de novos pedidos, reservas por telefone, alterações de data, hora, grupo e contactos. Sempre que corrigires o email, verifica o destinatário antes de guardar. As alterações internas de mesas, estados de sala e observações não geram emails.
- **Fila**. O servidor tenta enviar a cada minuto. Cada mensagem de cliente pode ter até cinco tentativas, com intervalos de dez minutos depois de uma falha. Se a decisão mudar antes de sair da fila, é enviada a versão mais recente. Um email aceite pelo Gmail não garante a entrega nem a leitura.
- **Falhas**. Verifica **Emails** e **Por contactar**. As mensagens falhadas não voltam à fila ao renovar o Gmail. Se a decisão ainda estiver válida, o cliente não tiver sido avisado e a autorização tiver sido recuperada, abre a ficha e escolhe **Repetir envio da decisão**. Para uma entrega incerta verifica os Enviados antes de qualquer contacto. Registar uma chamada não cancela tentativas em curso.

## Teste completo sem dados de clientes

1. Depois de receberes o teste técnico, abre [Reservas](https://noooanyway.github.io/Restaurante-Rex/reservas/) e cria um pedido para um dia de abertura futuro com o nome «TESTE — equipa». Usa um email e um telefone teus.
2. Confere o comprovativo no teu email e o aviso no Gmail da Furna. Abre o pedido na gestão e envia uma proposta para outra hora disponível.
3. Abre o link de resposta do email recebido e aceita a proposta por escrito. Confirma na ficha que a hora ainda não mudou.
4. Na gestão, revê e guarda o novo horário. Aprova, verifica a confirmação no email e marca a resposta como tratada. Cancela o teste e confirma o email de cancelamento e a libertação das mesas.
5. Faz um segundo pedido e recusa-o com uma nota. Confirma que o email de recusa inclui a nota. Não uses contactos de terceiros nos testes.
