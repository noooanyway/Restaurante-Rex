// Run locally. OAuth material stays in memory and is passed to Wrangler through stdin.
import { OAuth2Client } from 'google-auth-library';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { isAbsolute, relative, sep } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const wrangler = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
const owner = 'furna.restaurante00@gmail.com';
const sendScope = 'https://www.googleapis.com/auth/gmail.send';

// Only these messages can reach the terminal. Provider exceptions may contain secrets.
class SetupError extends Error {}

async function readClient() {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  console.log('Guarda o JSON da Google fora do repositório. No Explorador, usa «Copiar como caminho».');
  let input;
  try {
    input = (await rl.question('Cola aqui apenas o caminho do ficheiro JSON > ')).trim().replace(/^(["'])(.*)\1$/, '$2');
  } finally {
    rl.close();
  }

  if (!/\.json$/i.test(input)) throw new SetupError('Indica o caminho do ficheiro .json descarregado da Google.');
  const file = await realpath(input);
  const rel = relative(await realpath(root), file);
  if (!isAbsolute(rel) && !rel.startsWith('..' + sep)) {
    throw new SetupError('Move o JSON para a pasta Transferências, fora do repositório, e volta a executar o comando.');
  }

  const config = JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, '')).installed;
  if (![config?.client_id, config?.client_secret].every(value => typeof value === 'string' && value.trim())) {
    throw new SetupError('Escolhe o JSON de um cliente OAuth do tipo «Aplicação para computador».');
  }
  return config;
}

async function authorize(config) {
  const state = randomBytes(32).toString('hex');
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  let timer;
  try {
    const redirect = `http://127.0.0.1:${server.address().port}/callback`;
    const oauth = new OAuth2Client(config.client_id, config.client_secret, redirect);
    const { codeVerifier, codeChallenge } = await oauth.generateCodeVerifierAsync();
    const url = oauth.generateAuthUrl({
      access_type: 'offline', prompt: 'consent', scope: [sendScope], state,
      code_challenge: codeChallenge, code_challenge_method: 'S256', login_hint: owner,
    });
    const code = await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new SetupError('Passaram cinco minutos. Volta a executar o comando.')), 300000);
      server.on('request', (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        const callback = URL.parse(req.url, redirect);
        if (req.method !== 'GET' || callback?.pathname !== '/callback') {
          res.writeHead(404).end();
          return;
        }
        if (callback.searchParams.get('state') !== state) {
          res.writeHead(400).end('Pedido inválido.');
          return;
        }
        if (callback.searchParams.has('error')) {
          res.end('Autorização recusada. Volta ao terminal.');
          reject(new SetupError('A Google não concedeu autorização. Verifica a conta e a permissão de envio.'));
          return;
        }
        const value = callback.searchParams.get('code');
        if (!value) {
          res.writeHead(400).end('Código em falta.');
          return;
        }
        res.end('Autorização recebida. Volta ao terminal para confirmar o resultado.');
        resolve(value);
      });
      console.log(`\nAbre o endereço abaixo neste computador. Escolhe ${owner} e autoriza apenas o envio de emails.`);
      console.log('Não partilhes os endereços de autorização, códigos ou ficheiros de credenciais.\n');
      console.log(url);
    });
    const { tokens } = await oauth.getToken({ code, codeVerifier });
    if (!tokens.refresh_token || (tokens.scope && !tokens.scope.split(' ').includes(sendScope))) {
      throw new SetupError('Falta a autorização para o envio automático. Repete o comando e confirma a permissão de envio.');
    }
    return tokens.refresh_token;
  } finally {
    clearTimeout(timer);
    server.close();
  }
}

// A credential update resumes any PLANNED retries. Failed and uncertain
// deliveries are never automatically restarted. No customer data is queried.
async function reviewQueue() {
  const sql="SELECT count(*) AS waiting FROM gmail_outbox WHERE state IN ('queued','sending') AND event<>'test'";
  const {stdout}=await promisify(execFile)(process.execPath,[wrangler,'d1','execute','furna-reservas','--remote','--command',sql,'--json'],
    {cwd:root,windowsHide:true,timeout:45000});
  const waiting=JSON.parse(stdout)[0]?.results?.[0]?.waiting;
  if (!Number.isSafeInteger(waiting)) throw new SetupError('Não foi possível verificar a fila. A autorização não foi guardada.');
  console.log('Mensagens de reservas em fila ou em envio · '+waiting);
  if (waiting===0) return;
  const rl=createInterface({input:process.stdin,output:process.stdout});
  try {
    const answer=await rl.question('Estas mensagens podem sair ao ativar o Gmail. Escreve ATIVAR para continuar ou Enter para parar e verificar a gestão. ');
    if (answer.trim()!=='ATIVAR') throw new SetupError('Operação cancelada. As credenciais da Cloudflare não foram alteradas.');
  } finally {rl.close();}
}

// Update the three related secrets in one request so credentials never mix across projects.
function saveSecrets(config, refreshToken) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [wrangler, 'secret', 'bulk'], {
      cwd: root, stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true,
      env: { ...process.env, WRANGLER_LOG_SANITIZE: 'true' },
    });
    child.on('error', reject);
    child.stdin.on('error', reject);
    child.on('close', code => code === 0 ? resolve() : reject());
    child.stdin.end(JSON.stringify({
      GMAIL_CLIENT_ID: config.client_id,
      GMAIL_CLIENT_SECRET: config.client_secret,
      GMAIL_REFRESH_TOKEN: refreshToken,
    }) + '\n');
  });
}

let failure = 'Não consegui abrir o JSON da Google. Confirma o caminho e volta a tentar.';
try {
  const config = await readClient();
  failure = 'Não consegui concluir a autorização da Google. Verifica a ligação e volta a executar o comando.';
  const refreshToken = await authorize(config);
  failure = 'Não foi possível verificar a fila da Cloudflare. Confirma a sessão com npx wrangler login e repete o comando.';
  await reviewQueue();
  failure = 'Não consegui guardar a autorização na Cloudflare. Executa npx wrangler login e repete a configuração.';
  await saveSecrets(config, refreshToken);
  console.log('Autorização Gmail guardada na Cloudflare.');
  console.log(`Abre Gestão → Emails → Enviar email de teste. Confirma a receção em ${owner}, incluindo o spam.`);
} catch (error) {
  console.error(error instanceof SetupError ? error.message : failure);
  process.exitCode = 1;
}
