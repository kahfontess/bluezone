import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
export class InputError extends Error {
  constructor(message,status=422) {super(message);this.status=status;}
}
const hash=v=>createHash('sha256').update(v).digest('hex');
const identifier=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{16,64}$/.test(v);
export function plate(value) {
  const normalized=typeof value==='string'?value.trim().toUpperCase().replace(/[-\s]/g,''):'';
  if(!/^[A-Z]{3}(?:[0-9]{4}|[0-9][A-Z][0-9]{2})$/.test(normalized)) throw new InputError('Use uma placa fictícia no formato ABC1234 ou ABC1D23.');
  return normalized;
}
function photos(input) {
  if(!Array.isArray(input)||input.length!==4) throw new InputError('Adicione quatro imagens de teste, uma por vez.');
  return input.map(p=>{
    if(!p||typeof p.base64!=='string'||!/^[A-Za-z0-9+/]*={0,2}$/.test(p.base64)||p.base64.length%4) throw new InputError('Imagem inválida.');
    const bytes=Buffer.from(p.base64,'base64');
    if(!bytes.length||bytes.length>1024*1024) throw new InputError('Cada imagem deve ter até 1 MB.');
    const png=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
    const jpeg=bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes.at(-2)===255&&bytes.at(-1)===217;
    if(!png&&!jpeg) throw new InputError('Use imagens JPEG ou PNG.');
    return {bytes,type:png?'image/png':'image/jpeg'};
  });
}
export function openService(file,now=()=>Date.now()) {
  if(file!==':memory:') mkdirSync(dirname(file),{recursive:true});
  const db=new DatabaseSync(file);
  db.exec(`PRAGMA foreign_keys=ON;PRAGMA journal_mode=WAL;PRAGMA busy_timeout=3000;
  CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,token_hash TEXT UNIQUE NOT NULL,role TEXT NOT NULL,expires_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS tickets(id TEXT PRIMARY KEY,session_id TEXT NOT NULL REFERENCES sessions(id),submission_id TEXT NOT NULL,plate TEXT NOT NULL,hours INTEGER NOT NULL,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,cancelled INTEGER NOT NULL DEFAULT 0,UNIQUE(session_id,submission_id));
  CREATE INDEX IF NOT EXISTS plate_tickets ON tickets(plate,expires_at);
  CREATE TABLE IF NOT EXISTS incidents(id TEXT PRIMARY KEY,session_id TEXT NOT NULL REFERENCES sessions(id),submission_id TEXT NOT NULL,plate TEXT NOT NULL,note TEXT NOT NULL,payload_hash TEXT NOT NULL,created_at INTEGER NOT NULL,UNIQUE(session_id,submission_id));
  CREATE TABLE IF NOT EXISTS photos(id TEXT PRIMARY KEY,incident_id TEXT NOT NULL REFERENCES incidents(id),type TEXT NOT NULL,body BLOB NOT NULL);
  PRAGMA user_version=1;`);
  const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
  const role=(session,expected)=>{if(session.role!==expected)throw new InputError('Ação indisponível neste perfil de teste.',403);};
  const ticket=t=>({id:t.id,plate:t.plate,hours:t.hours,createdAt:t.created_at,expiresAt:t.expires_at,serverNow:now(),status:t.cancelled?'cancelled':t.expires_at>now()?'active':'expired',environment:'local-test',payment:'not-applicable'});
  const ownTicket=(s,id)=>{role(s,'citizen');const t=db.prepare('SELECT * FROM tickets WHERE id=? AND session_id=?').get(id,s.id);if(!t)throw new InputError('Ticket local não encontrado.',404);return t;};
  const ownIncident=(s,id)=>{role(s,'fiscal');const t=db.prepare('SELECT * FROM incidents WHERE id=? AND session_id=?').get(id,s.id);if(!t)throw new InputError('Registro local não encontrado.',404);return t;};
  return {
    createSession(input) {
      if(!input||!['citizen','fiscal'].includes(input.role))throw new InputError('Selecione um perfil local de teste.');
      const token=randomBytes(32).toString('base64url'),id=randomUUID(),expiresAt=now()+8*60*60*1000;
      db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(id,hash(token),input.role,expiresAt);
      return {token,role:input.role,expiresAt,environment:'local-test'};
    },
    authenticate(token) {
      if(typeof token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(token))throw new InputError('Inicie uma sessão local.',401);
      const s=db.prepare('SELECT id,role FROM sessions WHERE token_hash=? AND expires_at>?').get(hash(token),now());
      if(!s)throw new InputError('Sessão expirada. Inicie novamente.',401);return s;
    },
    endSession(s){db.prepare('UPDATE sessions SET expires_at=0 WHERE id=?').run(s.id);},
    createTicket(s,input) {
      role(s,'citizen');const p=plate(input?.plate),hours=input?.hours;
      if(!identifier(input?.submissionId)||!Number.isInteger(hours)||hours<1||hours>4)throw new InputError('Selecione uma duração de 1 a 4 horas e um envio válido.');
      return transaction(()=>{
        const previous=db.prepare('SELECT * FROM tickets WHERE session_id=? AND submission_id=?').get(s.id,input.submissionId);
        if(previous){if(previous.plate!==p||previous.hours!==hours)throw new InputError('Envio já utilizado com outros dados.',409);return {ticket:ticket(previous),created:false};}
        const active=db.prepare('SELECT id FROM tickets WHERE plate=? AND cancelled=0 AND expires_at>?').get(p,now());
        if(active)throw new InputError('Esta placa fictícia já tem um ticket local ativo.',409);
        const id=randomUUID(),created=now();
        db.prepare('INSERT INTO tickets(id,session_id,submission_id,plate,hours,created_at,expires_at) VALUES(?,?,?,?,?,?,?)').run(id,s.id,input.submissionId,p,hours,created,created+hours*3600000);
        return {ticket:ticket(ownTicket(s,id)),created:true};
      });
    },
    ticket(s,id){return ticket(ownTicket(s,id));},
    cancelTicket(s,id){const t=ownTicket(s,id);db.prepare('UPDATE tickets SET cancelled=1 WHERE id=?').run(t.id);return {ticket:ticket(ownTicket(s,id))};},
    inspect(s,value) {
      role(s,'fiscal');const p=plate(value);
      const t=db.prepare('SELECT * FROM tickets WHERE plate=? ORDER BY created_at DESC,rowid DESC LIMIT 1').get(p);
      // Never expose a citizen session or identity to the inspector.
      return {plate:p,found:!!t,status:t?ticket(t).status:'no-local-ticket',expiresAt:t?.expires_at??null,serverNow:now(),environment:'local-test'};
    },
    createIncident(s,input) {
      role(s,'fiscal');const p=plate(input?.plate),note=typeof input?.note==='string'?input.note.trim():'';
      if(!identifier(input?.submissionId)||note.length<5||note.length>1000)throw new InputError('Descreva o teste com 5 a 1000 caracteres.');
      const images=photos(input?.photos),fingerprint=hash(JSON.stringify({p,note,photos:images.map(x=>hash(x.bytes))}));
      return transaction(()=>{
        const old=db.prepare('SELECT * FROM incidents WHERE session_id=? AND submission_id=?').get(s.id,input.submissionId);
        if(old){if(old.payload_hash!==fingerprint)throw new InputError('Envio já utilizado com outros dados.',409);return {incident:{id:old.id,plate:old.plate,photoCount:4},created:false};}
        const id=randomUUID();db.prepare('INSERT INTO incidents VALUES(?,?,?,?,?,?,?)').run(id,s.id,input.submissionId,p,note,fingerprint,now());
        const insert=db.prepare('INSERT INTO photos VALUES(?,?,?,?)');for(const image of images)insert.run(randomUUID(),id,image.type,image.bytes);
        return {incident:{id,plate:p,photoCount:4,environment:'local-test'},created:true};
      });
    },
    incident(s,id){const t=ownIncident(s,id);return {id:t.id,plate:t.plate,note:t.note,createdAt:t.created_at,photos:db.prepare('SELECT id,type FROM photos WHERE incident_id=?').all(id),environment:'local-test'};},
    photo(s,id,photoId){ownIncident(s,id);const p=db.prepare('SELECT type,body FROM photos WHERE incident_id=? AND id=?').get(id,photoId);if(!p)throw new InputError('Imagem não encontrada.',404);return p;},
    close(){db.close();}
  };
}
