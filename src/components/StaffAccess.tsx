import { useEffect, useRef, useState, type FormEvent } from 'react';
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import type { PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import { message, timeZone, type Call } from './staff';
import StaffIcon from './StaffIcon';
import SessionList from './SessionList';

import type { Login } from './useShift';
type Access = {
  id:string; name:string; role:'owner'|'manager'; state:'invited'|'pending'|'active';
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
  const [role,setRole] = useState<Access['role']>();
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
      if (current) {
        const registration = data as {options:PublicKeyCredentialCreationOptionsJSON;role:Access['role']};
        setRole(registration.role);
        setOptions(registration.options);
      }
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
        if (!(data.role==='admin' || (['owner','manager'].includes(data.role) && data.name))) throw Error('Acesso indisponível. Tenta novamente.');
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
        {options && <strong>{options.user.displayName} · {role==='owner'?'Proprietário':'Funcionário'}</strong>}
        <button onClick={proceed} disabled={busy || !options}><StaffIcon name="access"/>{!options?'A validar convite…':busy?'A criar…':'Criar chave de acesso'}</button>
        <small>Depois, compara o número que aparecer com quem te convidou.</small>
      </>}
    <button className="staff-text" onClick={close} disabled={busy}>Voltar à entrada</button>
  </div>;
  return <div className="device-entry">
    {verification ? <>
      <h2>A aguardar aprovação</h2>
      <strong className="access-code">{formatCode(verification)}</strong>
      <p>Mostra este número a quem te convidou ou confirma-o por telefone. Quando autorizar o acesso, já podes entrar.</p>
    </> : <p>Usa o rosto, a impressão digital ou o PIN do dispositivo onde guardaste a tua chave.</p>}
    <button type="button" onClick={proceed} disabled={busy}>
      <StaffIcon name="device"/>{busy?'A confirmar…':'Entrar com o dispositivo'}
    </button>
    {!verification && <small>Para entrar no computador com o telemóvel, escolhe a opção de usar outro dispositivo.</small>}
  </div>;
}

export function OwnerFields() {
  return <>
    <input type="hidden" name="username" value="Administrador técnico" autoComplete="username"/>
    <label>Chave do administrador técnico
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
      : 'Entrada rápida desativada. As outras sessões do administrador técnico foram encerradas.');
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
    <div className="access-person"><h2 id="owner-device">Entrada rápida do administrador técnico</h2>
      {key && <span>{key.active?'Ativa':'Por configurar'}</span>}</div>
    {key===undefined ? <p role="status">A verificar a configuração…</p> : !key ? <p>A entrada rápida está indisponível. Usa a chave e o código.
      {' '}<button className="staff-text" onClick={()=>{setKey(undefined);setRetry(n=>n+1);}}>Verificar novamente</button></p>
    : !action ? <>
      {key.active ? <p>Usa <strong>Entrar com o dispositivo</strong> no início do turno. A chave do administrador técnico e o código continuam disponíveis para recuperação.
        {key.createdAt && <small>Ativada em {formatTime(key.createdAt)} · Açores</small>}</p>
      : <p>Entra com o PIN, o rosto ou a impressão digital. Guarda a chave num dispositivo pessoal ao qual só tu tenhas acesso.</p>}
      <button className={key.active?'staff-outline danger':''} onClick={()=>{
        setError('');setNotice('');
        if (!key.active && !browserSupportsWebAuthn()) return setError(unsupported);
        setAction(key.active?'remove':'add');
      }}><StaffIcon name="device"/>{key.active?'Desativar entrada rápida':'Ativar entrada rápida'}</button>
    </> : <>
      {options ? <div className="device-entry">
        <p>Guarda a chave do administrador técnico no teu dispositivo pessoal e confirma o desbloqueio.</p>
        <button disabled={busy} onClick={register}><StaffIcon name="device"/>{busy?'A ativar…':'Guardar no dispositivo'}</button>
      </div> : <form onSubmit={verify}>
        <p>{action==='remove'?'A chave guardada deixa de dar acesso e as outras sessões do administrador técnico serão encerradas.'
          :'Confirma que és o administrador técnico com a tua chave e o código atual da aplicação.'}</p>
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
export function OwnerAccess({call,version,technical}:{call:Call;version:number;technical:boolean}) {
  const [people,setPeople] = useState<Access[]>();
  const [links,setLinks] = useState<Record<string,string>>({});
  const [copied,setCopied] = useState('');
  const [error,setError] = useState('');
  const [feedback,setFeedback] = useState('');
  const [busy,setBusy] = useState(false);
  const [reload,setReload] = useState(0);
  const [role,setRole] = useState<Access['role']>('manager');
  const [name,setName] = useState('');
  const sequence = useRef(0);
  const hasOwner = people?.some(p=>p.role==='owner');
  const pending = people?.some(p=>p.state!=='active');

  useEffect(()=>{
    if (busy) return;
    let active = true;
    async function load() {
      const current = ++sequence.current;
      try {
        const {accesses} = await call('/admin/access') as {accesses:Access[]};
        if (!active || current!==sequence.current) return;
        if (!Array.isArray(accesses)) throw Error('Atualiza a página para consultar os acessos.');
        setPeople(accesses);
        setLinks(old=>Object.fromEntries(Object.entries(old).filter(([id])=>
          accesses.some(p=>p.id===id && p.state==='invited'))));
        if (accesses.some(p=>p.role==='owner')) setRole('manager');
      } catch(err) { if (active && current===sequence.current) setError(message(err)); }
    }
    void load();
    const timer = pending ? window.setInterval(()=>{if (!document.hidden) void load();},15000) : undefined;
    return ()=>{ active=false; clearInterval(timer); };
  },[call,version,reload,busy,pending]);

  function refresh() {
    setError('');
    setFeedback('');
    setReload(n=>n+1);
  }
  async function update(action:'invite'|'approve'|'revoke', person?:Access) {
    if (busy) return;
    if (person) {
      const question = action==='approve'
        ? 'Confirmaste que os números coincidem? Autorizar '+person.name+' como '+profile(person)+'?'
        : person.state==='active'?'Revogar o acesso de '+person.name+' e terminar todas as suas sessões?'
        :'Cancelar o convite de '+person.name+'?';
      if (!window.confirm(question)) return;
    }
    setBusy(true);
    sequence.current++;
    setError('');
    setFeedback('');
    try {
      const data = !person ? {name,role} : action==='approve'
        ? {id:person.id,verification:person.verification} : {id:person.id,state:person.state};
      const {access,token} = await call('/admin/access/'+action,'POST',data) as Result;
      if (token && access) {
        const url = location.origin+location.pathname+'#convite='+token;
        setLinks(old=>({...old,[access.id]:url}));
        setName('');
        setRole('manager');
        setCopied('');
      }
      setPeople(old=>[...(access?[access]:[]),...(old??[]).filter(p=>p.id!==(person?.id??access?.id))]);
      if (action==='approve') setFeedback('Acesso autorizado. '+person?.name+' já pode entrar com o dispositivo.');
      if (action==='revoke') setFeedback(person?.state==='active'?'Acesso revogado e sessões encerradas.':'Convite cancelado.');
      setReload(n=>n+1);
    } catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }
  async function copy(id:string) {
    setError('');
    try { await navigator.clipboard.writeText(links[id]); setCopied(id); }
    catch { (document.getElementById('invite-'+id) as HTMLInputElement)?.select(); setError('Seleciona e copia a ligação manualmente.'); }
  }
  const profile = (p:Access)=>p.role==='owner'?'Proprietário':'Funcionário';

  return <>
    <section className="access-grid account-access" aria-label="Gerir pessoas">
      <div className="access-card">
        <div className="access-heading"><StaffIcon name="access" size={24}/><h2>{technical?'Acessos ao restaurante':'A minha equipa'}</h2></div>
        {people && <form onSubmit={event=>{event.preventDefault();void update('invite');}}>
          <label>Nome da pessoa<input name="displayName" value={name} onChange={e=>setName(e.target.value)} placeholder="Nome e apelido" required maxLength={80} autoComplete="off"/></label>
          {technical && <label>Perfil<select value={role} onChange={e=>setRole(e.target.value as Access['role'])}>
            <option value="manager">Funcionário</option>
            <option value="owner" disabled={hasOwner}>Proprietário{hasOwner?' · já atribuído':''}</option>
          </select></label>}
          <button disabled={busy || !name.trim() || (role==='owner' && hasOwner)}>Criar convite</button>
        </form>}
        <small>{role==='owner'?'O proprietário pode gerir toda a equipa, os horários e a capacidade da sala.':'Os funcionários gerem reservas e o serviço de sala.'} O convite e a aprovação têm de ficar concluídos em 30 minutos.</small>
        {error && <p className="admin-alert" role="alert">{error}</p>}
        {feedback && <p className="staff-success" role="status">{feedback}</p>}
        <div className="access-person"><h3>Pessoas e convites</h3>
          <button className="staff-text" disabled={busy} onClick={refresh}><StaffIcon name="refresh" size={16}/>Atualizar lista</button></div>
        {!people && !error && <p role="status">A consultar acessos…</p>}
        {people?.length===0 && <p>Ainda não há pessoas convidadas.</p>}
        {people?.map(p=><article key={p.id} className="team-person">
          <div className="access-person"><div><h3>{p.name}</h3><small>{profile(p)}</small></div><span>{labels[p.state]}</span></div>
          {p.state==='invited' && (links[p.id] ? <>
            <p>Envia esta ligação em privado a {p.name}. Copia-a antes de sair desta página.</p>
            <div className="access-copy">
              <input aria-label={'Ligação de convite de '+p.name} id={'invite-'+p.id} readOnly value={links[p.id]} onFocus={e=>e.currentTarget.select()}/>
              <button onClick={()=>copy(p.id)}>{copied===p.id?'Ligação copiada':'Copiar ligação'}</button>
            </div></> : <p>A aguardar o registo no dispositivo. Se perdeste a ligação, cancela o convite e cria outro.</p>)}
          {p.state==='pending' && p.verification && <>
            <p>Pede a {p.name} que te diga o número no ecrã, pessoalmente ou por telefone. Autoriza apenas se os números coincidirem.</p>
            <strong className="access-code">{formatCode(p.verification)}</strong>
          </>}
          {p.expires_at && <small>Válido até {formatTime(p.expires_at)} · Açores</small>}
          <div className="staff-actions">
            {p.state==='invited' && <button disabled={busy} onClick={refresh}>Verificar convite</button>}
            {p.state==='pending' && <button disabled={busy} onClick={()=>update('approve',p)}>Autorizar acesso</button>}
            <button className="staff-outline danger" disabled={busy} onClick={()=>update('revoke',p)}>{p.state==='active'?'Revogar acesso':'Cancelar convite'}</button>
          </div>
        </article>)}
      </div>
      <aside className="access-help">
        <h3>Como convidar</h3>
        <p>Envia a ligação à pessoa. No telemóvel, ela escolhe <strong>Criar chave de acesso</strong>. Compara o número apresentado nos dois ecrãs antes de autorizar.</p>
        <h3>Depois da aprovação</h3>
        <p>Cada pessoa usa <strong>Entrar com o dispositivo</strong> para abrir a gestão com a sua própria chave.</p>
        {technical && <><h3>Proprietário</h3><p>Podes convidar um proprietário. Ele pode criar e revogar acessos de funcionários. Só tu podes substituir o proprietário.</p></>}
        <h3>Funcionários</h3><p>Podem gerir reservas, contactos, mesas e bloqueios. Não podem alterar as definições nem convidar outras pessoas.</p>
        <h3>Dispositivo perdido</h3><p>Revoga o acesso e cria um novo convite. Para desligar um único dispositivo, usa <strong>Terminar sessão</strong>.</p>
      </aside>
    </section>
    <SessionList call={call} version={version} account={String(reload)}/>
    {technical && <OwnerKey call={call} changed={()=>setReload(n=>n+1)} version={version}/>}
  </>;
}
