import 'server-only';
import {randomUUID} from 'node:crypto';
import {sessionKey as hash,sessionReceipt,readSessionReceipt,verifiedSession} from './session-evidence.ts';
import {clerkClient} from '@clerk/nextjs/server';
import {cookies} from 'next/headers';
import {currentAccountAccess} from '../authentication/account-clerk.ts';
import {employeeSession} from '../authentication/clerk.ts';
import {applicationDatabase} from '../database/application.ts';
import {captureVisit,readActivity,recordSession,requireActivityAdmin,type ActivityQuery} from './repository.ts';
const receiptName='juyu-activity-session';
export async function observeActivitySession(request:Request){
 const session=await employeeSession(),jar=await cookies();
 if(session.status!=='signed_in'){
  if(session.status!=='signed_out')throw Error('ACTIVITY_UNAVAILABLE');
  const receipt=readSessionReceipt(jar.get(receiptName)?.value,process.env.CLERK_SECRET_KEY!);if(!receipt)throw Error('UNAUTHENTICATED');
  const remote=await(await clerkClient()).sessions.getSession(receipt.id);
  if(remote.userId!==receipt.user||!['ended','revoked','expired'].includes(remote.status))throw Error('UNAUTHENTICATED');
  await applicationDatabase().notificationPool.query('SELECT juyu.end_activity_session($1,$2,$3)',[hash(receipt.id),receipt.user,remote.status]);jar.delete(receiptName);return {signedOut:true};
 }
 const access=await currentAccountAccess();if(['unavailable','unconfigured'].includes(access.status))throw Error('ACTIVITY_UNAVAILABLE');
 const {notificationPool:issuer}=applicationDatabase();
 const key=hash(session.sessionId),exists=await issuer.query('SELECT member_id FROM juyu.activity_sessions WHERE session_key=$1',[key]);
 if(exists.rows.length&&exists.rows[0].member_id!==session.userId)throw Error('CONFLICT');
 if(!exists.rows.length){
  const remote=await(await clerkClient()).sessions.getSession(session.sessionId),evidence=verifiedSession(session,remote);
  const member=(await issuer.query('SELECT display_name,verified_email FROM juyu.members WHERE clerk_user_id=$1',[session.userId])).rows[0];
  const user=member?null:await(await clerkClient()).users.getUser(session.userId);
  const name=member?.display_name||[user?.firstName,user?.lastName].filter(Boolean).join(' ')||session.userId;
  const email=member?.verified_email||user?.emailAddresses.find(e=>e.id===user.primaryEmailAddressId)?.emailAddress||null;
  const client=evidence.client||request.headers.get('user-agent')?.replace(/[\x00-\x1f]/g,'').slice(0,500)||null;
  await recordSession(issuer,{...evidence,memberId:session.userId,result:access.status==='ready'?'success':'denied',client,name,email});
 }
 jar.set(receiptName,sessionReceipt({id:session.sessionId,user:session.userId},process.env.CLERK_SECRET_KEY!),{httpOnly:true,sameSite:'strict',secure:new URL(process.env.APP_ORIGIN!).protocol==='https:',path:'/'});
 if(access.status!=='ready')throw Error('FORBIDDEN');return {session:key};
}
async function ready(){const a=await currentAccountAccess();if(a.status!=='ready')throw Error(a.status==='signed_out'?'UNAUTHENTICATED':['unavailable','unconfigured'].includes(a.status)?'ACTIVITY_UNAVAILABLE':'FORBIDDEN');return a;}
export async function activityPage(query:ActivityQuery){const a=await ready();if(a.viewer.role!=='super_admin')throw Error('FORBIDDEN');return applicationDatabase().database.run(a.viewer,c=>readActivity(c,query),true);}
export async function activityVisit(input:unknown){const a=await ready();return applicationDatabase().database.run(a.viewer,c=>captureVisit(c,input,hash(a.sessionId)));}
export async function activityExport(query:ActivityQuery){
 const a=await ready();if(a.viewer.role!=='super_admin')throw Error('FORBIDDEN');const {database}=applicationDatabase();
 const items=await database.run(a.viewer,async c=>{
  const items=[];for(let offset=0;;offset+=100){const page=await readActivity(c,{...query,offset,limit:100});items.push(...page.items);if(!page.hasMore)break;if(items.length>=10000)throw Error('EXPORT_TOO_LARGE');}return items;
 },true);
 // Export pagination shares one snapshot; logging the export rechecks current privileges.
 await database.run(a.viewer,async c=>{await requireActivityAdmin(c);await c.query(`INSERT INTO juyu.activity_operations(id,actor_id,actor_name,action,category,target_label,at) SELECT $1,juyu.actor_id(),coalesce(display_name,clerk_user_id),'audit.export','system','操作记录 CSV',clock_timestamp() FROM juyu.members WHERE clerk_user_id=juyu.actor_id()`,['export:'+randomUUID()]);});
 return items;
}
