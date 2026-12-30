import { useEffect, useRef, useState, type FormEvent } from 'react';
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import type { PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import { message, timeZone, type Call } from './staff';
import StaffIcon from './StaffIcon';
import SessionList from './SessionList';

import type { Login } from './useShift';
type Access = {
  id:string; name:string; state:'invited'|'pending'|'active';
  expires_at:number|null; last_login:number|null; verification:string|null;
};
type Result = {access:Access|null;token?:string};
type EntryProps = {
  call:Call; invitation:string; close:()=>void; enter:(data:Login)=>Promise<void>;
  busy:boolean; setBusy:(value:boolean)=>void; report:(text:string)=>void;
};
const unsupported = 'Abre esta página no Safari, Chrome ou Edge atualizado, num dispositivo com bloqueio de ecrã.';
const formatTime = (seconds:number) => new Date(seconds*1000).toLocaleString('pt-PT',{dateStyle:'short',timeStyle:'short',timeZone});
const formatCode = (value:string) => value.slice(0,3)+' '+value.slice(3);

export function DeviceEntry({call,invitation,close,enter,busy,setBusy,report}:EntryProps) {
  const [options,setOptions] = useState<PublicKeyCredentialCreationOptionsJSON>();
  const [verification,setVerification] = useState('');
  const [retry,setRetry] = useState(0);
  const [problem,setProblem] = useState('');
  useEffect(()=>{
    if (!invitation || verification) return;
    if (!browserSupportsWebAuthn()) { setProblem(unsupported); return; }
    let current = true;
    setOptions(undefined);
    setProblem('');
    call('/admin/passkey/register-options','POST',{token:invitation}).then(data=>{
      if (current) setOptions((data as {options:PublicKeyCredentialCreationOptionsJSON}).options);
    }).catch(err=>{ if (current) setProblem(message(err)); });
    return ()=>{ current=false; };
  },[invitation,call,retry,verification]);

  async function proceed() {
    if (!browserSupportsWebAuthn()) { report(unsupported); return; }
    setBusy(true);
    report('');
    try {
      if (invitation && !verification) {
        if (!options) return;
        const response = await startRegistration({optionsJSON:options});
        const result = await call('/admin/passkey/register','POST',{response}) as {verification:string};
        setVerification(result.verification);
      } else {
        const result = await call('/admin/passkey/login-options','POST',{}) as {options:PublicKeyCredentialRequestOptionsJSON};
        const response = await startAuthentication({optionsJSON:result.options});
        const data = await call('/admin/passkey/login','POST',{response}) as Login & {role:string};
        if (!(data.role==='owner' || (data.role==='manager' && data.name))) throw Error('Acesso indisponível. Tenta novamente.');
        await enter(data);
      }
    } catch (err) {
      report(err instanceof Error && ['WebAuthnError','NotAllowedError','AbortError','InvalidStateError','SecurityError'].includes(err.name)
        ? 'O dispositivo não concluiu o pedido. Confirma o desbloqueio do ecrã e tenta novamente no teu navegador habitual.'
        : message(err));
      if (invitation && !verification) setRetry(v=>v+1);
    } finally { setBusy(false); }
  }
  if (invitation && !verification) return <div className="device-entry">
    {problem ? <><p className="admin-alert" role="alert">{problem}</p><button onClick={()=>setRetry(v=>v+1)}>Tentar novamente</button></>
      : <>
        <p>Usa o teu dispositivo pessoal. Guarda a chave na tua conta e confirma com o PIN, impressão digital ou rosto.</p>
        {options && <strong>{options.user.displayName} · Gestão de reservas</strong>}
        <button onClick={proceed} disabled={busy || !options}><StaffIcon name="access"/>{!options?'A validar convite…':busy?'A criar…':'Criar chave de acesso'}</button>
        <small>Depois, compara o número que aparecer com o proprietário.</small>
      </>}
    <button className="staff-text" onClick={close} disabled={busy}>Voltar à entrada</button>
  </div>;
  return <div className="device-entry">
    {verification ? <>
      <h2>A aguardar aprovação</h2>
      <strong className="access-code">{formatCode(verification)}</strong>
      <p>Mostra este número ao proprietário ou confirma-o por telefone. Quando autorizar o acesso, já podes entrar.</p>
    </> : <p>Usa o rosto, a impressão digital ou o PIN do dispositivo onde guardaste a tua chave.</p>}
    <button type="button" onClick={proceed} disabled={busy}>
      <StaffIcon name="device"/>{busy?'A confirmar…':'Entrar com o dispositivo'}
    </button>
    {!verification && <small>Para entrar no computador com o telemóvel, escolhe a opção de usar outro dispositivo.</small>}
  </div>;
}

export function OwnerFields() {
  return <>
    <input type="hidden" name="username" value="Proprietário" autoComplete="username"/>
    <label>Chave do proprietário
      <input type="password" name="password" autoComplete="current-password" maxLength={512} required/>
    </label>
    <label>Código da aplicação
      <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="6 dígitos" required/>
    </label>
  </>;
}

type KeyState = {active:boolean;createdAt?:number};
function OwnerKey({call,changed,version}:{call:Call;changed:()=>void;version:number}) {
  const [key,setKey] = useState<KeyState|null>();
  const [action,setAction] = useState<'add'|'remove'>();
  const [options,setOptions] = useState<PublicKeyCredentialCreationOptionsJSON>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [retry,setRetry] = useState(0);
  useEffect(()=>{
    if (action) return;
    let active=true;
    call('/admin/owner-key').then(data=>{
      if (active) setKey(data as KeyState);
    }).catch(()=>{if (active) setKey(null);});
    return ()=>{active=false;};
  },[call,version,action,retry]);

  function finish(state:KeyState) {
    setKey(state);
    setAction(undefined);
    setOptions(undefined);
    setNotice(state.active ? 'Entrada rápida ativa. Da próxima vez, escolhe «Entrar com o dispositivo».'
      : 'Entrada rápida desativada. As outras sessões do proprietário foram encerradas.');
    try { localStorage.setItem('furna.gestao.metodo',state.active?'device':'code'); } catch { /* Optional. */ }
    changed();
  }
  async function verify(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !action) return;
    const form=new FormData(event.currentTarget);
    const code=event.currentTarget.elements.namedItem('code');
    const credentials={password:form.get('password'),code:form.get('code')};
    setBusy(true);
    setError('');
    try {
      if (action==='remove') {
        finish(await call('/admin/owner-key/revoke','POST',credentials) as KeyState);
      } else {
        const result=await call('/admin/owner-key/options','POST',credentials) as {options:PublicKeyCredentialCreationOptionsJSON};
        setOptions(result.options);
      }
    } catch (err) {
      if (code instanceof HTMLInputElement) {code.value='';code.focus();}
      setError(message(err));
    } finally {setBusy(false);}
  }

  // Start the native prompt from a direct click, including on mobile Safari.
  async function register() {
    if (!options || busy) return;
    setBusy(true);
    setError('');
    try {
      const response=await startRegistration({optionsJSON:options});
      finish(await call('/admin/owner-key/register','POST',{response}) as KeyState);
    } catch(err) {
      setOptions(undefined);
      setAction(undefined);
      setError(err instanceof Error && ['WebAuthnError','NotAllowedError','AbortError','InvalidStateError','SecurityError'].includes(err.name)
        ? 'O dispositivo não concluiu o registo. Podes repetir a ativação quando quiseres.' : message(err));
    } finally {setBusy(false);}
  }
  return <section className="access-card owner-key" aria-labelledby="owner-device">
    <div className="access-person"><h2 id="owner-device">Entrada rápida do proprietário</h2>
      {key && <span>{key.active?'Ativa':'Por configurar'}</span>}</div>
    {key===undefined ? <p role="status">A verificar a configuração…</p> : !key ? <p>A entrada rápida está indisponível. Usa a chave e o código.
      {' '}<button className="staff-text" onClick={()=>{setKey(undefined);setRetry(n=>n+1);}}>Verificar novamente</button></p>
    : !action ? <>
      {key.active ? <p>Usa <strong>Entrar com o dispositivo</strong> no início do turno. A chave do proprietário e o código continuam disponíveis para recuperação.
        {key.createdAt && <small>Ativada em {formatTime(key.createdAt)} · Açores</small>}</p>
      : <p>Entra com o PIN, o rosto ou a impressão digital. Guarda a chave num dispositivo pessoal ao qual só tu tenhas acesso.</p>}
      <button className={key.active?'staff-outline danger':''} onClick={()=>{
        setError('');setNotice('');
        if (!key.active && !browserSupportsWebAuthn()) return setError(unsupported);
        setAction(key.active?'remove':'add');
      }}><StaffIcon name="device"/>{key.active?'Desativar entrada rápida':'Ativar entrada rápida'}</button>
    </> : <>
      {options ? <div className="device-entry">
        <p>Guarda a chave do proprietário no teu dispositivo pessoal e confirma o desbloqueio.</p>
        <button disabled={busy} onClick={register}><StaffIcon name="device"/>{busy?'A ativar…':'Guardar no dispositivo'}</button>
      </div> : <form onSubmit={verify}>
        <p>{action==='remove'?'A chave guardada deixa de dar acesso e as outras sessões do proprietário serão encerradas.'
          :'Confirma que és o proprietário com a tua chave e o código atual da aplicação.'}</p>
        <OwnerFields/>
        <button disabled={busy} className={action==='remove'?'destructive':''}>
          {busy?'A verificar…':action==='remove'?'Confirmar desativação':'Verificar e continuar'}
        </button>
      </form>}
      <button className="staff-text" disabled={busy} onClick={()=>{setAction(undefined);setOptions(undefined);setError('');}}>Cancelar</button>
    </>}
    {notice && <p className="staff-success" role="status">{notice}</p>}
    {error && <p className="admin-alert" role="alert">{error}</p>}
  </section>;
}

const labels = {invited:'Convite criado',pending:'Por autorizar',active:'Ativo'};
export function OwnerAccess({call,version}:{call:Call;version:number}) {
  const [sessionRevision,setSessionRevision] = useState(0);
  const [access,setAccess] = useState<Access|null>();
  const [inviteLink,setInviteLink] = useState<{id:string;url:string}>();
  const [copied,setCopied] = useState(false);
  const [error,setError] = useState('');
  const [feedback,setFeedback] = useState('');
  const [busy,setBusy] = useState(false);
  const [reload,setReload] = useState(0);
  const sequence = useRef(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(()=>{
    const current = ++sequence.current;
    call('/admin/access').then(data=>{
      if (sequence.current!==current) return;
      const {access:person} = data as Result;
      setAccess(person);
      if (person?.state!=='invited') setInviteLink(undefined);
      setError('');
    }).catch(err=>{ if (sequence.current===current) setError(message(err)); });
    return ()=>{ sequence.current++; };
  },[call,version,reload]);

  useEffect(()=>{
    if (!access?.expires_at) return;
    const timer = window.setTimeout(()=>setReload(n=>n+1),Math.max(30000,access.expires_at*1000-Date.now()+1000));
    return ()=>window.clearTimeout(timer);
  },[access]);

  async function update(action:'invite'|'approve'|'revoke', data:object) {
    if (busy) return;
    setBusy(true);
    sequence.current++;
    setError('');
    setFeedback('');
    try {
      const result = await call('/admin/access/'+action,'POST',data) as Result;
      setAccess(result.access);
      setInviteLink(result.token && result.access
        ? {id:result.access.id,url:location.origin+location.pathname+'#convite='+result.token} : undefined);
      setCopied(false);
      if (action==='approve') setFeedback('Acesso autorizado. Já pode entrar com o dispositivo.');
      if (action==='revoke') setFeedback(access?.state==='active'?'Acesso revogado. A chave deixou de funcionar.':'Convite cancelado.');
    } catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }
  function invite(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void update('invite',{name:new FormData(event.currentTarget).get('displayName')});
  }
  const link = inviteLink && inviteLink.id===access?.id ? inviteLink.url : '';
  async function copy() {
    setError('');
    try { await navigator.clipboard.writeText(link); setCopied(true); }
    catch { input.current?.select(); setError('Seleciona e copia a ligação manualmente.'); }
  }

  const active = access?.state==='active';
  const revoke = active?'Revogar acesso':'Cancelar convite';
  return <>
    <OwnerKey call={call} changed={()=>setSessionRevision(n=>n+1)} version={version}/>
    <SessionList key={sessionRevision} call={call} version={version} account={active?access.id:undefined}/>
    <section className="access-grid">
    <div className="access-card">
      <div className="access-heading"><StaffIcon name="access" size={26}/><h2>Gestão de reservas</h2></div>
      {error && <p className="admin-alert" role="alert">{error}</p>}
      {feedback && <p className="staff-success" role="status">{feedback}</p>}
      {access===undefined && !error && <p role="status">A consultar acessos…</p>}
      {access===null && <>
        <p>Podes convidar uma pessoa para gerir o serviço com a sua própria chave de acesso.</p>
        <form onSubmit={invite}>
          <label>Nome da pessoa<input name="displayName" placeholder="Nome e apelido" required maxLength={80} autoComplete="off"/></label>
          <button disabled={busy}>Criar convite</button>
        </form>
        <small>O convite é válido durante 30 minutos. Só fica ativo depois de o autorizares aqui.</small>
      </>}
      {access && <>
        <div className="access-person"><h3>{access.name}</h3><span>{labels[access.state]}</span></div>
        {access.state==='invited' && <>
          {link ? <>
            <p>Envia esta ligação em privado a {access.name}. Só pode ser usada uma vez.</p>
            <div className="access-copy">
              <input aria-label="Ligação de convite" readOnly value={link} ref={input} onFocus={event=>event.target.select()}/>
              <button onClick={copy}>{copied?'Ligação copiada':'Copiar ligação'}</button>
            </div>
          </> : <p>Já existe um convite. Se perdeste a ligação, cancela o convite e cria outro.</p>}
          <p>Quando a pessoa criar a chave no dispositivo dela, seleciona <strong>Verificar convite</strong>.</p>
        </>}
        {access.state==='pending' && access.verification && <>
          <p>Pede a {access.name} que te diga o número que aparece no ecrã, pessoalmente ou por telefone.</p>
          <strong className="access-code">{formatCode(access.verification)}</strong>
          <p>Autoriza apenas se os números coincidirem. Se forem diferentes, cancela o convite.</p>
        </>}
        {access.expires_at && <small>Válido até {formatTime(access.expires_at)} · Açores</small>}
        {active && <>
          <p>Para iniciar sessão, {access.name} só tem de escolher <strong>Entrar com o dispositivo</strong> na página de gestão.</p>
          <small>Para desligar apenas um dispositivo, escolhe Terminar sessão na lista acima.</small>
        </>}
        <div className="staff-actions">
          {access.state==='invited' && <button disabled={busy} onClick={()=>setReload(n=>n+1)}><StaffIcon name="refresh"/>Verificar convite</button>}
          {access.state==='pending' && <button disabled={busy} onClick={()=>{
            if (window.confirm('Confirmaste com '+access.name+' que os números coincidem? Autorizar a gestão de reservas?'))
              void update('approve',{id:access.id,verification:access.verification});
          }}>Autorizar acesso</button>}
          <button className="staff-outline danger" disabled={busy} onClick={()=>{
            if (window.confirm(revoke+' de '+access.name+'? Para voltar a entrar será preciso um novo convite.'))
              void update('revoke',{id:access.id,state:access.state});
          }}>{revoke}</button>
        </div>
      </>}
    </div>
    <aside className="access-help">
      <h3>O que pode fazer a equipa?</h3>
      <p>Consultar os dados dos clientes, registar contactos, criar, alterar e decidir reservas, organizar a sala e bloquear horários.</p>
      <h3>Reservado ao proprietário</h3>
      <p>Gerir acessos, alterar o número de mesas e lugares e consultar as definições de email.</p>
      <h3>Dispositivo perdido ou troca de pessoa</h3>
      <p>Revoga o acesso e cria outro convite. A tua chave e o código da aplicação continuam só contigo.</p>
    </aside>
    </section>
  </>;
}
