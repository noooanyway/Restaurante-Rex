import { CompactEncrypt, compactDecrypt, generateSecret } from 'jose';

// The Worker and GitHub Pages are on different sites. Keep only a sealed
// envelope for this browser profile. No password, authenticator code or booking is stored.
const slot = 'furna.gestao.turno.v2';
let held:string|null = null;
const pageSlot = slot+'.page';
const store = 'keys';
const algorithm = 'A256GCM';
const encoder = new TextEncoder();

function openKeys():Promise<IDBDatabase> {
  return new Promise((resolve,reject)=>{
    const request = indexedDB.open('furna.gestao',1);
    request.onupgradeneeded = ()=>request.result.createObjectStore(store);
    request.onsuccess = ()=>resolve(request.result);
    request.onerror = ()=>reject(request.error);
  });
}

async function keys<T>(mode:IDBTransactionMode, run:(bucket:IDBObjectStore)=>IDBRequest<T>):Promise<T> {
  const db = await openKeys();
  try {
    return await new Promise<T>((resolve,reject)=>{
      const transaction = db.transaction(store,mode);
      const result = run(transaction.objectStore(store));
      transaction.oncomplete = ()=>resolve(result.result);
      transaction.onabort = ()=>reject(transaction.error);
    });
  } finally { db.close(); }
}

export function forgetShift() {
  try {
    const saved = localStorage.getItem(slot);
    if (held && saved!==held) return; // Another tab already signed in.
    held=null;
    localStorage.removeItem(slot);
    localStorage.removeItem(pageSlot);
    if (saved) {
      const id = saved.split(':',1)[0];
      void keys('readwrite',bucket=>bucket.delete(id)).catch(()=>{});
    }
  } catch { /* Storage may be disabled. The server still handles logout. */ }
}

// Never persist search terms, reservation details, drafts or invitations.
export function rememberPage(view:string,date:string) {
  try {
    if (localStorage.getItem(slot)) localStorage.setItem(pageSlot,JSON.stringify({view,date}));
  } catch { /* Optional browser storage. */ }
}

export function readPage():{view?:string;date?:string} {
  try { return JSON.parse(localStorage.getItem(pageSlot) || '{}') || {}; }
  catch { return {}; }
}

export async function rememberShift(token:string, seconds:number) {
  forgetShift();
  const id = String(Date.now()+seconds*1000)+'.'+crypto.randomUUID();
  try {
    const key = await generateSecret(algorithm,{extractable:false});
    const envelope = await new CompactEncrypt(encoder.encode(token))
      .setProtectedHeader({alg:'dir',enc:algorithm}).encrypt(key);
    await keys('readwrite',bucket=>{
      // Expired keys from tabs closed without Sair can be discarded.
      bucket.delete(IDBKeyRange.upperBound(String(Date.now())));
      return bucket.add(key,id);
    });
    held=id+':'+envelope;
    localStorage.setItem(slot,held);
    return true;
  } catch {
    void keys('readwrite',bucket=>bucket.delete(id)).catch(()=>{});
    return false;
  }
}

export async function readShift() {
  let saved;
  try { saved = localStorage.getItem(slot); }
  catch { return; }
  if (!saved) return;
  held=saved;
  const [id,envelope] = saved.split(':');
  const key = await keys<CryptoKey|undefined>('readonly',bucket=>bucket.get(id));
  if (!key || !envelope) {
    forgetShift();
    return;
  }
  try {
    const {plaintext} = await compactDecrypt(envelope,key,{
      keyManagementAlgorithms:['dir'],contentEncryptionAlgorithms:[algorithm],
    });
    if (saved===localStorage.getItem(slot)) return new TextDecoder().decode(plaintext);
  } catch {
    forgetShift();
    return;
  }
}

export function profileChanged(event:StorageEvent) {
  return (event.key===slot || event.key===null) && event.newValue!==held;
}
