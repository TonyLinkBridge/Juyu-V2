/** Pinned production rollout. Default is read-only; --apply installs only 0061. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {Pool,type PoolClient} from 'pg';

const ref='zscxaqjqjoouiolkoxbi',version='0061_activity_read_policy',apply=process.argv.includes('--apply');
const env=parseEnv(await readFile('.env.local','utf8'));
assert.equal(new URL(env.NEXT_PUBLIC_SUPABASE_URL??'https://invalid.local').hostname,`${ref}.supabase.co`);
assert.ok(env.JUYU_DATABASE_ADMIN_PASSWORD&&env.JUYU_DATABASE_CA_CERT,'MISSING_CONFIGURATION');
const directory=new URL('../src/server/database/migrations/',import.meta.url);
const files=(await readdir(directory)).filter(f=>f.endsWith('.sql')&&f.slice(0,-4)<version).sort();
assert.equal(files.length,60,'UNEXPECTED_LOCAL_LEDGER');
const expected=await Promise.all(files.map(async f=>({version:f.slice(0,-4),checksum:createHash('sha256').update(await readFile(new URL(f,directory))).digest('hex')})));
const sql=await readFile(new URL(`${version}.sql`,directory),'utf8');
const target={version,checksum:createHash('sha256').update(sql).digest('hex')};
const pool=new Pool({host:'aws-0-ap-southeast-1.pooler.supabase.com',port:5432,user:`postgres.${ref}`,password:env.JUYU_DATABASE_ADMIN_PASSWORD,database:'postgres',ssl:{rejectUnauthorized:true,ca:env.JUYU_DATABASE_CA_CERT},max:1,connectionTimeoutMillis:10000,statement_timeout:60000,lock_timeout:3000,...(!apply?{options:'-c default_transaction_read_only=on'}:{})});

async function ledger(c:PoolClient){const rows=(await c.query('SELECT version,checksum FROM juyu.schema_migrations ORDER BY version')).rows;const installed=rows.at(-1)?.version===version;assert.deepEqual(rows,installed?[...expected,target]:expected,'UNEXPECTED_SCHEMA');return installed;}
async function snapshot(c:PoolClient,tables:string[]){
 const result:Record<string,unknown>={};
 for(const table of tables){const quoted=`"${table.replaceAll('"','""')}"`;result[table]=(await c.query(`SELECT count(*)::int AS count,md5(COALESCE(string_agg(md5(row_to_json(t)::text),'' ORDER BY row_to_json(t)::text),'')) AS digest FROM juyu.${quoted} t`)).rows[0];}
 return result;
}
async function verify(c:PoolClient){
 const tables=(await c.query("SELECT relname,relrowsecurity,has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE') AS anon_access,has_table_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,DELETE') AS public_user_access FROM pg_class WHERE relnamespace='juyu'::regnamespace AND relname=ANY($1::text[]) ORDER BY relname",[['activity_operations','activity_sessions','activity_visits','activity_presence']])).rows;
 assert.equal(tables.length,4,'ACTIVITY_TABLES_MISSING');for(const t of tables){assert.equal(t.relrowsecurity,true);assert.equal(t.anon_access,false);assert.equal(t.public_user_access,false);}
 const functions=(await c.query("SELECT proname,prosecdef,proconfig,has_function_privilege('anon',oid,'EXECUTE') AS anon_access,has_function_privilege('authenticated',oid,'EXECUTE') AS public_user_access FROM pg_proc WHERE pronamespace='juyu'::regnamespace AND (proname LIKE 'activity_%' OR proname IN ('protect_activity_operation','end_activity_session'))")).rows;
 assert.equal(functions.length,11,'ACTIVITY_FUNCTIONS_MISSING');for(const f of functions){assert.equal(f.prosecdef,true);assert.ok(f.proconfig.includes('search_path=pg_catalog, juyu'));assert.equal(f.anon_access,false);assert.equal(f.public_user_access,false);}
 assert.equal((await c.query("SELECT has_function_privilege('juyu_context_issuer','juyu.end_activity_session(text,text,text)','EXECUTE') AS allowed")).rows[0].allowed,true);
}
let client:PoolClient|undefined,phase='connect';
try{
 client=await pool.connect();phase='ledger';const installed=await ledger(client);
 const counts=(await client.query('SELECT (SELECT count(*)::int FROM juyu.documents) AS documents,(SELECT count(*)::int FROM juyu.revisions) AS revisions,(SELECT count(*)::int FROM juyu.audit_log) AS audits,(SELECT count(*)::int FROM juyu.reviews) AS reviews')).rows[0];
 console.log(JSON.stringify({project:ref,latest:installed?version:expected.at(-1)!.version,pending:!installed,counts}));
 if(apply){
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
  try{
   phase='lock';await client.query('SELECT pg_advisory_xact_lock(84620908)');const exists=await ledger(client);
   const tables=(await client.query("SELECT tablename FROM pg_tables WHERE schemaname='juyu' AND tablename<>'schema_migrations' ORDER BY tablename")).rows.map(r=>r.tablename);
   phase='before-fingerprint';const before=await snapshot(client,tables);
   phase='install';if(!exists){await client.query(sql);await client.query('INSERT INTO juyu.schema_migrations(version,checksum) VALUES($1,$2)',[version,target.checksum]);}
   phase='verify';assert.equal(await ledger(client),true);await verify(client);
   phase='after-fingerprint';assert.deepEqual(await snapshot(client,tables),before,'BUSINESS_DATA_CHANGED');
   phase='commit';await client.query('COMMIT');console.log(JSON.stringify({applied:exists?[]:[version],verified:true,originalTablesUnchanged:true,originalTableCount:tables.length}));
  }catch(e){await client.query('ROLLBACK');throw e;}
 }else if(installed){phase='verify';await verify(client);console.log(JSON.stringify({verified:true,readOnly:true}));}
}catch(e){const code=typeof e==='object'&&e!==null&&'code'in e&&typeof e.code==='string'&&/^[A-Z0-9]{5}$/.test(e.code)?e.code:'CHECK_FAILED';console.error(`ACTIVITY_ROLLOUT_FAILED:${phase}:${code}`);process.exitCode=1;}
finally{client?.release();await pool.end();}
