# Furna · Procedimento de proteção de dados

O [aviso ao cliente](https://noooanyway.github.io/Restaurante-Rex/privacidade/) acompanha o formulário de reserva. O proprietário deve manter a identificação e os contactos atualizados e validar os fundamentos, os prazos e as garantias dos fornecedores com apoio qualificado.

## No serviço

- Usa apenas o teu acesso e não deixes a ficha de um cliente visível ao público. Termina a sessão quando entregares o equipamento.
- Para um grupo que já está à porta usa **Sentar sem reserva**, sem recolher contactos. Para uma marcação usa os dados necessários à sua gestão. Evita registar dados de saúde, informações de terceiros ou observações desnecessárias.
- Por defeito as folhas do dia omitem contactos e notas. O nome da pessoa continua a ser um dado pessoal. Mantém as folhas e os CSV sob controlo da equipa. Destrói os exemplares de trabalho após reconciliar o serviço. Nunca os publiques no Git.

## Quando um cliente pede acesso, retificação ou eliminação

1. Encaminha o pedido em privado para o responsável. Regista a data, o tipo de pedido e o prazo de resposta num meio reservado. Pede a referência e verifica a identidade por um canal já confirmado. Evita solicitar documentos desnecessários.
2. Em **Todas as reservas**, pesquisa a referência e confirma o grupo e a data. Verifica também os contactos, o histórico, comunicações, exportações e eventuais cópias em papel. Não partilhes a folha de outros clientes.
3. Para um acesso, fornece apenas os dados do titular e a informação aplicável através de um canal privado verificado. Para uma retificação, usa a ficha e confirma o resultado. Para oposição, limitação ou portabilidade, encaminha o pedido para análise do responsável.
4. Para eliminação antecipada, o responsável deve confirmar o âmbito e eventuais obrigações de conservação. O painel não apaga fichas a pedido. Se aplicável, um técnico autorizado deve eliminar os dados associados à referência verificada, o histórico e as filas em conjunto, sem afetar outras reservas. Cancelar uma mesa não apaga os dados.
5. Regista a decisão, informa a pessoa e conserva apenas o comprovativo necessário. Controla os prazos do [artigo 12.º do RGPD](https://eur-lex.europa.eu/eli/reg/2016/679/oj?locale=pt). Ao recuperar uma cópia antiga, volta a aplicar eliminações e restrições antes de disponibilizar os dados.

## Conservação e controlo

A limpeza diária considera a data da visita nos Açores. Por defeito, apaga as reservas com mais de 90 dias, o respetivo histórico e os registos das filas de envio. O proprietário pode mudar o prazo em **Definições → Horários → Regras de reserva**. Reduzir o prazo afeta também as reservas existentes na execução seguinte. O prazo é uma escolha operacional a validar, sem valor de regra universal.

O servidor tenta a execução diária a partir das 02:00 UTC e volta a verificar a cada hora. O painel indica a última execução e a contagem de registos removidos. Se estiver em atraso, solicita uma verificação das execuções agendadas. A aplicação não guarda os contactos no registo desta manutenção.

A limpeza da base principal não elimina os dados já enviados, ficheiros exportados ou correspondência. As cópias de rotina rodam após nova verificação, com 14 dias na base remota e 60 no perfil Windows. A Cloudflare tem ainda [histórico próprio de recuperação](https://developers.cloudflare.com/d1/reference/time-travel/). Revê esses mecanismos, a correspondência e a destruição de cópias recuperadas conforme as instruções do responsável.
