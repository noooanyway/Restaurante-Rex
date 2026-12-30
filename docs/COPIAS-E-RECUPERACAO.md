# Furna — Cópias e recuperação

Como proprietário, abre **Gestão → Definições → Cópias de segurança**. Confirma a hora da última cópia verificada de cada origem. O painel avisa se uma execução falhar, se faltar uma cópia ou se já tiverem passado mais de 30 horas desde o último sucesso. Os avisos aparecem no painel, sem envio por email.

| Origem | Funcionamento | Limites |
| --- | --- | --- |
| Cloudflare | O Worker copia a base `furna-reservas` para a base privada `furna-backups` às 03:00 UTC, mesmo com o computador desligado. Em caso de falha, tenta novamente após 30 minutos. | Guarda 14 dias e só elimina cópias antigas após verificar uma nova. As duas bases pertencem à mesma conta Cloudflare. |
| Windows | A tarefa `FurnaBackup` cria ficheiros cifrados em `%USERPROFILE%\Documents\Furna-Backups`. Por predefinição corre às 10:00 locais, com três novas tentativas a intervalos de 15 minutos. | Requer sessão Windows iniciada, acesso Wrangler e rede. A abertura do ficheiro depende do perfil Windows que o criou. Após uma cópia regular verificada, os ficheiros diários padrão com mais de 60 dias são removidos. Os ficheiros recuperados e as pastas personalizadas requerem eliminação manual segura. |

As cópias incluem reservas, contactos, mesas, horários, bloqueios e histórico. Excluem as sessões e as chaves da equipa. As mensagens pendentes ficam desativadas para evitar reenvios. Guarda os meios de recuperação da conta Cloudflare e do acesso do proprietário em local seguro, separado do computador.

## Verificar sem alterar as reservas

Usa o PowerShell na raiz de `furna-github`, com Node.js 24 e acesso à Cloudflare. Faz este ensaio mensalmente e após mudanças na base. Cada verificação deve mostrar `PASS`. O restauro de teste decorre em memória.

```powershell
node cloudflare/backup-tool.mjs list
node cloudflare/backup-tool.mjs verify-remote

$pasta = Join-Path $env:USERPROFILE 'Documents\Furna-Backups'
$copia = Get-ChildItem -LiteralPath $pasta -Filter 'furna-*.dpapi' -File |
  Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (!$copia) { throw 'Não há cópias locais.' }
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\cloudflare\verify-backup.ps1 -BackupFile $copia.FullName
```

Se falhar, conserva as cópias anteriores. Confirma a ligação e a conta com `npx wrangler whoami`. No Windows consulta `Get-ScheduledTaskInfo -TaskName FurnaBackup`, o espaço livre e `%LOCALAPPDATA%\Furna\backup-falhas.log`. Na Cloudflare verifica as execuções agendadas do Worker e as ligações `DB` e `BACKUPS`. Se a base crescer, revê a capacidade do processo de cópia, que atualmente recusa exportações acima de 8 388 608 unidades de texto antes da compressão.

## Se perderes o computador

1. Se a base em produção estiver intacta, continua a usá-la. Revoga as sessões do equipamento perdido em **Acessos** e revê os acessos às contas externas.
2. No novo computador Windows, instala Node.js 24, obtém o repositório e abre o PowerShell na pasta `furna-github`. Executa os comandos seguintes, avançando apenas se cada um terminar com sucesso.

```powershell
npm ci
npx wrangler login
node cloudflare/backup-tool.mjs list
node cloudflare/backup-tool.mjs verify-remote
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\cloudflare\backup-encrypted.ps1 -RecoverRemote
```

3. O último comando guarda uma cópia `furna-recuperada-*.dpapi` no novo perfil. Para escolher uma cópia anterior, usa o valor `stamp` da lista como argumento de `verify-remote` e acrescenta `-Stamp` seguido do mesmo número a `-RecoverRemote`. As datas da lista estão em UTC.
4. Quando a base em produção estiver operacional, instala novamente a tarefa e cria uma cópia local de teste. Confirma o resultado no painel.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\cloudflare\setup-backup-task.ps1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\cloudflare\backup-encrypted.ps1
```

## Se a própria base de reservas estiver danificada

**Não importes SQL sobre a base ativa.** Pede ao responsável técnico que suspenda novas gravações, envios e rotação de cópias, preserve a base atual e selecione a última cópia íntegra anterior ao problema.

Após a importação numa base isolada, verifica o esquema antes de servir pedidos. Se faltar a tabela `owner_passkey`, aplica `cloudflare/migration-011.sql`. Se faltar a coluna `role` em `staff_access`, aplica depois `cloudflare/migration-012.sql` numa única importação. Não repitas a migração 012. Para versões com mensagens personalizadas, aplica também a migração 013 se faltar a coluna `mail_language` em `reservations`. As cópias da aplicação excluem os acessos e as sessões. O administrador técnico entra com a chave e o código, ativa novamente a entrada rápida e convida o proprietário, que volta a convidar cada funcionário.

1. Verifica e recupera a cópia como indicado acima. Define `$ficheiro` com o caminho completo do ficheiro `.dpapi` escolhido e `$destino` com um novo caminho `.sql` numa pasta privada, fora do repositório e de pastas sincronizadas.
2. Só para o restauro real, executa `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\cloudflare\restore-encrypted.ps1 -BackupFile $ficheiro -OutputFile $destino`. O SQL contém dados pessoais em claro.
3. Importa o SQL numa base D1 **nova e vazia**, isolada do serviço público. O ficheiro já contém o esquema. Confere a integridade, os horários, as reservas e as mesas. Reconcilia alterações posteriores à cópia, volta a aplicar as eliminações e o prazo de conservação em vigor antes da abertura e verifica o acesso do proprietário.
4. Só depois muda a ligação `DB` para a base validada, mantendo a anterior para eventual reversão. Revê também o nome da base de origem em `cloudflare/backup-tool.mjs` se tiver mudado. Volta a convidar a equipa, revê as mensagens pendentes e retoma o serviço e as cópias. Elimina o SQL temporário e confirma uma nova cópia de cada origem.
