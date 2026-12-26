import { CompactEncrypt, compactDecrypt, generateSecret } from 'jose';

// The Worker and GitHub Pages are on different sites. Keep only a sealed
// envelope in this tab. No password, authenticator code or booking is stored.
const slot = 'furna.gestao.turno.v1';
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
    const saved = sessionStorage.getItem(slot);
    sessionStorage.removeItem(slot);
    sessionStorage.removeItem(pageSlot);
    if (saved) {
      const id = saved.split(':',1)[0];
      void keys('readwrite',bucket=>bucket.delete(id)).catch(()=>{});
    }
  } catch { /* Storage may be disabled. The server still handles logout. */ }
}

// Never persist search terms, reservation details, drafts or invitations.
export function rememberPage(view:string,date:string) {
  try {
    if (sessionStorage.getItem(slot)) sessionStorage.setItem(pageSlot,JSON.stringify({view,date}));
  } catch { /* Optional browser storage. */ }
}

export function readPage():{view?:string;date?:string} {
  try { return JSON.parse(sessionStorage.getItem(pageSlot) || '{}') || {}; }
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
    sessionStorage.setItem(slot,id+':'+envelope);
    return true;
  } catch {
    void keys('readwrite',bucket=>bucket.delete(id)).catch(()=>{});
    return false;
  }
}

export async function readShift() {
  let saved;
  try { saved = sessionStorage.getItem(slot); }
  catch { return; }
  if (!saved) return;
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
    return new TextDecoder().decode(plaintext);
  } catch {
    forgetShift();
    return;
  }
}
