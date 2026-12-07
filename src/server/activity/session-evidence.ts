import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {isIP} from 'node:net';
export const sessionKey=(id:string)=>createHash('sha256').update(id).digest('hex');
type Receipt={id:string;user:string};
const mac=(value:string,secret:string)=>createHmac('sha256',secret).update('activity-receipt:'+value).digest('hex');
/** This receipt can confirm a previous session's end; it never grants access. */
export function sessionReceipt(receipt:Receipt,secret:string){const value=Buffer.from(JSON.stringify(receipt)).toString('base64url');return value+'.'+mac(value,secret);}
export function readSessionReceipt(raw:string|undefined,secret:string):Receipt|null{
 try{if(!raw||raw.length>1500)return null;const parts=raw.split('.');if(parts.length!==2)return null;const [value,signature]=parts,expected=mac(value,secret);if(signature.length!==expected.length||!timingSafeEqual(Buffer.from(signature),Buffer.from(expected)))return null;const p=JSON.parse(Buffer.from(value,'base64url').toString());return typeof p.id==='string'&&p.id.length>0&&typeof p.user==='string'&&p.user.length>0?p:null;}catch{return null;}
}
export function verifiedSession(identity:{userId:string;sessionId:string},remote:{id:string;userId:string;status:string;createdAt:number;latestActivity?:{ipAddress?:string;browserName?:string;browserVersion?:string;deviceType?:string}}){
 if(remote.userId!==identity.userId||remote.id!==identity.sessionId||remote.status!=='active'||!Number.isFinite(remote.createdAt)||remote.createdAt>Date.now()+1000)throw Error('UNAUTHENTICATED');
 const activity=remote.latestActivity,ip=activity?.ipAddress;
 return {key:sessionKey(remote.id),createdAt:new Date(remote.createdAt).toISOString(),ip:ip&&isIP(ip)?ip:null,client:[activity?.browserName,activity?.browserVersion,activity?.deviceType].filter(Boolean).join(' · ')||null};
}
