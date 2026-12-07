import {csvCell,activityQuery} from '../../activity/model.ts';
import type {ActivityEvent} from './repository.ts';
import {readAnalyticsBody} from '../analytics/http.ts';
import {requireMediaOrigin} from '../media/upload.ts';
import {activityEnabled} from '../../config/activity.ts';
export const activityHeaders={'Cache-Control':'private, no-store',Vary:'Cookie, Authorization'};
export async function activityResponse(action:()=>Promise<Response|unknown>,enabled=activityEnabled(process.env)){try{if(!enabled)throw Error('ACTIVITY_UNAVAILABLE');const value=await action();return value instanceof Response?value:Response.json(value,{headers:activityHeaders});}catch(e){const code=e instanceof Error?e.message.split(':')[0]:'';const statuses:Record<string,number>={UNAUTHENTICATED:401,FORBIDDEN:403,INVALID_INPUT:400,CONFLICT:409,NOT_FOUND:404,EXPORT_TOO_LARGE:413};const status=statuses[code]??503;return Response.json({error:status===503?'ACTIVITY_UNAVAILABLE':code},{status,headers:activityHeaders});}}
export function activityInput(request:Request){requireMediaOrigin(request,process.env.APP_ORIGIN);return readAnalyticsBody(request);}
export {activityQuery};
export function activityCsv(items:ActivityEvent[]){return '\uFEFF'+[['记录编号','操作人','邮箱','操作','对象','时间','IP','客户端','修改明细'],...items.map(e=>[e.id,e.actor.name,e.actor.email,e.actionLabel,e.target.label,e.createdAt,e.ip,e.userAgent,JSON.stringify(e.changes)])].map(row=>row.map(csvCell).join(',')).join('\r\n');}
