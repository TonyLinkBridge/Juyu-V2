-- A read projection of existing immutable histories. No credentials or URL queries.
CREATE TABLE juyu.activity_operations (
 id text PRIMARY KEY,actor_id text,actor_name text NOT NULL,actor_email text,
 action text NOT NULL,category text NOT NULL,target_id text,target_label text NOT NULL,target_path text,
 at timestamptz NOT NULL,before_data jsonb,after_data jsonb
);
CREATE INDEX activity_operations_recent ON juyu.activity_operations(at DESC,id DESC);
ALTER TABLE juyu.activity_operations ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT ON juyu.activity_operations TO juyu_runtime;
CREATE POLICY activity_operations_read ON juyu.activity_operations FOR SELECT TO juyu_runtime USING(juyu.is_super_admin() AND juyu.review_admin_eligible(juyu.actor_id()));
CREATE POLICY activity_export_record ON juyu.activity_operations FOR INSERT TO juyu_runtime WITH CHECK(juyu.is_super_admin() AND juyu.review_admin_eligible(juyu.actor_id()) AND actor_id=juyu.actor_id() AND action='audit.export');
CREATE FUNCTION juyu.protect_activity_operation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,juyu AS $$
BEGIN
 -- A projection must not retain a second copy of content after the existing permanent-delete command.
 IF TG_OP='UPDATE' AND NEW.before_data IS NULL AND NEW.after_data=jsonb_build_object('保留说明','资料已永久删除，仅保留操作元数据。')
 AND (to_jsonb(NEW)-ARRAY['before_data','after_data'])=(to_jsonb(OLD)-ARRAY['before_data','after_data'])
 AND OLD.category='documents' AND OLD.action<>'document.fragment'
 AND EXISTS(SELECT 1 FROM juyu.lifecycle_contexts WHERE backend_pid=pg_backend_pid() AND transaction_id=txid_current() AND document_id=OLD.target_id AND action='purge') THEN RETURN NEW;END IF;
 RAISE EXCEPTION 'IMMUTABLE: activity evidence';
END $$;
CREATE TRIGGER activity_operations_immutable BEFORE UPDATE OR DELETE ON juyu.activity_operations FOR EACH ROW EXECUTE FUNCTION juyu.protect_activity_operation();
REVOKE ALL ON FUNCTION juyu.protect_activity_operation() FROM PUBLIC;
CREATE FUNCTION juyu.activity_snapshot(doc text,rev integer) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,juyu AS $$
 SELECT jsonb_build_object('标题',r.title,'正文',r.body,'内容块',r.content_blocks,'可见范围',r.audience,'简介',r.description,'更新说明',r.release_note,'标签',r.tags,'自定义字段',r.custom_fields,
 '分类',coalesce((SELECT jsonb_agg(category_id ORDER BY category_id) FROM juyu.revision_categories WHERE document_id=doc AND revision_id=rev),'[]')) FROM juyu.revisions r WHERE r.document_id=doc AND r.revision_id=rev
$$;
CREATE FUNCTION juyu.activity_document(a juyu.audit_log) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,juyu AS $$
DECLARE prior integer;before_value jsonb;after_value jsonb;who juyu.members;doc juyu.documents;
BEGIN
 SELECT revision_id INTO prior FROM juyu.audit_log WHERE document_id=a.document_id AND sequence<a.sequence ORDER BY sequence DESC LIMIT 1;
 before_value:=juyu.activity_snapshot(a.document_id,prior);after_value:=juyu.activity_snapshot(a.document_id,a.revision_id);
 SELECT * INTO who FROM juyu.members WHERE clerk_user_id=a.actor_id;SELECT * INTO doc FROM juyu.documents WHERE id=a.document_id;
 INSERT INTO juyu.activity_operations VALUES('document:'||a.document_id||':'||a.sequence,a.actor_id,coalesce(who.display_name,a.actor_id),who.verified_email,
 'document.'||CASE a.action WHEN 'edit' THEN 'save' WHEN 'direct_publish' THEN 'publish' WHEN 'purge' THEN 'permanent-delete' ELSE a.action END,'documents',a.document_id,coalesce(after_value->>'标题',before_value->>'标题',a.document_id),'/admin/history?id='||a.document_id,a.at,
 CASE WHEN before_value IS NULL THEN NULL ELSE before_value||jsonb_build_object('操作',CASE WHEN a.sequence>0 THEN (SELECT action FROM juyu.audit_log WHERE document_id=a.document_id AND sequence=a.sequence-1) END) END,
 after_value||jsonb_build_object('操作',a.action,'审核原因',a.reason)) ON CONFLICT DO NOTHING;
END $$;
CREATE FUNCTION juyu.activity_document_trigger() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,juyu AS $$ BEGIN PERFORM juyu.activity_document(NEW);RETURN NEW;END $$;
CREATE TRIGGER activity_document AFTER INSERT ON juyu.audit_log FOR EACH ROW EXECUTE FUNCTION juyu.activity_document_trigger();
SELECT juyu.activity_document(a) FROM juyu.audit_log a ORDER BY a.document_id,a.sequence;
CREATE FUNCTION juyu.activity_purge_trigger() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,juyu AS $$
DECLARE who juyu.members;previous jsonb;
BEGIN
 SELECT * INTO who FROM juyu.members WHERE clerk_user_id=NEW.actor_id;
 previous:=jsonb_build_object('保留说明','资料已永久删除，仅保留操作元数据。');
 UPDATE juyu.activity_operations SET before_data=NULL,after_data=previous WHERE target_id=NEW.document_id AND category='documents' AND action<>'document.fragment';
 INSERT INTO juyu.activity_operations VALUES('purge:'||NEW.document_id,NEW.actor_id,coalesce(who.display_name,NEW.actor_id),who.verified_email,'document.permanent-delete','documents',NEW.document_id,NEW.title,NULL,NEW.deleted_at,NULL,previous) ON CONFLICT DO NOTHING;RETURN NEW;
END $$;
CREATE TRIGGER activity_purge AFTER INSERT ON juyu.deletion_receipts FOR EACH ROW EXECUTE FUNCTION juyu.activity_purge_trigger();
CREATE FUNCTION juyu.activity_upload_trigger() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,juyu AS $$
DECLARE who juyu.members;a juyu.assets;
BEGIN
 SELECT * INTO who FROM juyu.members WHERE clerk_user_id=NEW.actor_id;SELECT * INTO a FROM juyu.assets WHERE id=NEW.asset_id;
 INSERT INTO juyu.activity_operations VALUES('upload:'||NEW.id,NEW.actor_id,coalesce(who.display_name,NEW.actor_id),who.verified_email,CASE WHEN NEW.status='ready' THEN 'media.upload' ELSE 'media.'||NEW.status END,'media',NEW.asset_id::text,a.filename,NULL,NEW.at,NULL,jsonb_build_object('文件名',a.filename,'类型',a.mime_type,'字节',a.byte_size,'状态',NEW.status));RETURN NEW;
END $$;
CREATE TRIGGER activity_upload AFTER INSERT ON juyu.upload_events FOR EACH ROW EXECUTE FUNCTION juyu.activity_upload_trigger();
CREATE FUNCTION juyu.activity_setting_trigger() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,juyu AS $$
DECLARE x jsonb;previous jsonb;who juyu.members;entity text;stamp timestamptz;
BEGIN
 x:=to_jsonb(NEW);entity:=coalesce(x->>'setting_id',x->>'category_id',x->>'form_id');stamp:=coalesce((x->>'changed_at')::timestamptz,(x->>'created_at')::timestamptz);
 EXECUTE format('SELECT config FROM juyu.%I WHERE %I::text=$1 AND version=$2',TG_TABLE_NAME,CASE TG_TABLE_NAME WHEN 'setting_versions' THEN 'setting_id' WHEN 'category_versions' THEN 'category_id' ELSE 'form_id' END) INTO previous USING entity,(x->>'version')::integer-1;
 SELECT * INTO who FROM juyu.members WHERE clerk_user_id=x->>'changed_by';
 INSERT INTO juyu.activity_operations VALUES(TG_TABLE_NAME||':'||entity||':'||(x->>'version'),x->>'changed_by',coalesce(who.display_name,x->>'changed_by','系统'),who.verified_email,'settings.update','system',entity,coalesce(x->'config'->>'name',x->'config'->>'title','设置'),NULL,stamp,previous,x->'config') ON CONFLICT DO NOTHING;RETURN NEW;
END $$;
CREATE TRIGGER activity_settings AFTER INSERT ON juyu.setting_versions FOR EACH ROW EXECUTE FUNCTION juyu.activity_setting_trigger();
CREATE TRIGGER activity_categories AFTER INSERT ON juyu.category_versions FOR EACH ROW EXECUTE FUNCTION juyu.activity_setting_trigger();
CREATE TRIGGER activity_forms AFTER INSERT ON juyu.form_versions FOR EACH ROW EXECUTE FUNCTION juyu.activity_setting_trigger();
REVOKE ALL ON FUNCTION juyu.activity_snapshot(text,integer),juyu.activity_document(juyu.audit_log),juyu.activity_document_trigger(),juyu.activity_purge_trigger(),juyu.activity_upload_trigger(),juyu.activity_setting_trigger() FROM PUBLIC;

CREATE TABLE juyu.activity_sessions (
 session_key text PRIMARY KEY CHECK(session_key ~ '^[a-f0-9]{64}$'),member_id text NOT NULL,
 created_at timestamptz NOT NULL,observed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 actor_name text,actor_email text,
 result text NOT NULL CHECK(result IN('success','denied')),ip inet,client text,
 ended_at timestamptz,end_result text CHECK(end_result IN('ended','revoked','expired')),
 CHECK((ended_at IS NULL)=(end_result IS NULL))
);
CREATE INDEX activity_sessions_member_date ON juyu.activity_sessions(member_id,created_at DESC);
ALTER TABLE juyu.activity_sessions ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON juyu.activity_sessions TO juyu_runtime;
CREATE POLICY activity_sessions_read ON juyu.activity_sessions FOR SELECT TO juyu_runtime USING(juyu.is_super_admin() AND juyu.review_admin_eligible(juyu.actor_id()));
CREATE TABLE juyu.activity_visits (
 id uuid PRIMARY KEY,member_id text NOT NULL,session_key text NOT NULL CHECK(session_key ~ '^[a-f0-9]{64}$'),path text NOT NULL,label text NOT NULL,document_id text,revision integer CHECK(revision>0),
 CHECK((document_id IS NULL)=(revision IS NULL)),
 started_at timestamptz NOT NULL DEFAULT clock_timestamp(),last_at timestamptz NOT NULL DEFAULT clock_timestamp(),ended_at timestamptz,
 sequence integer NOT NULL CHECK(sequence>=0),client_total integer NOT NULL CHECK(client_total BETWEEN 0 AND 43200000),effective_ms integer NOT NULL DEFAULT 0 CHECK(effective_ms BETWEEN 0 AND 43200000)
);
CREATE INDEX activity_visits_member_date ON juyu.activity_visits(member_id,started_at DESC);
ALTER TABLE juyu.activity_visits ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE ON juyu.activity_visits TO juyu_runtime;
CREATE POLICY activity_visits_read ON juyu.activity_visits FOR SELECT TO juyu_runtime USING(member_id=juyu.actor_id() OR juyu.is_super_admin() AND juyu.review_admin_eligible(juyu.actor_id()));
CREATE POLICY activity_visits_insert ON juyu.activity_visits FOR INSERT TO juyu_runtime WITH CHECK(member_id=juyu.actor_id());
CREATE POLICY activity_visits_update ON juyu.activity_visits FOR UPDATE TO juyu_runtime USING(member_id=juyu.actor_id()) WITH CHECK(member_id=juyu.actor_id());
CREATE TABLE juyu.activity_presence(member_id text PRIMARY KEY,credited_at timestamptz NOT NULL DEFAULT clock_timestamp());
ALTER TABLE juyu.activity_presence ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE ON juyu.activity_presence TO juyu_runtime;
CREATE POLICY activity_presence_owner ON juyu.activity_presence FOR ALL TO juyu_runtime USING(member_id=juyu.actor_id()) WITH CHECK(member_id=juyu.actor_id());
-- Authentication evidence is written only by the server's existing identity issuer.
GRANT SELECT,INSERT ON juyu.activity_sessions TO juyu_context_issuer;
CREATE POLICY activity_session_issuer_read ON juyu.activity_sessions FOR SELECT TO juyu_context_issuer USING(true);
CREATE POLICY activity_session_issuer_insert ON juyu.activity_sessions FOR INSERT TO juyu_context_issuer WITH CHECK(true);
CREATE FUNCTION juyu.end_activity_session(p_key text,p_member text,p_result text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,juyu AS $$
BEGIN
 IF p_result NOT IN('ended','revoked','expired') THEN RAISE EXCEPTION 'INVALID_INPUT';END IF;
 UPDATE juyu.activity_sessions SET ended_at=clock_timestamp(),end_result=p_result WHERE session_key=p_key AND member_id=p_member AND ended_at IS NULL;
END $$;
REVOKE ALL ON FUNCTION juyu.end_activity_session(text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION juyu.end_activity_session(text,text,text) TO juyu_context_issuer;
-- Reuse historical settings, rather than inventing old request metadata.
INSERT INTO juyu.activity_operations
SELECT 'setting-history:'||h.kind||':'||h.id||':'||h.version,h.actor,coalesce(m.display_name,h.actor,'系统'),m.verified_email,'settings.update','system',h.id::text,coalesce(h.config->>'name',h.config->>'title','设置'),NULL,h.stamp,
 lag(h.config) OVER(PARTITION BY h.kind,h.id ORDER BY h.version),h.config
FROM juyu.setting_history_rows() h LEFT JOIN juyu.members m ON m.clerk_user_id=h.actor;
CREATE FUNCTION juyu.activity_member_trigger() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,juyu AS $$
DECLARE who juyu.members;target juyu.members;
BEGIN
 IF NEW.status<>'applied' THEN RETURN NEW;END IF;
 SELECT * INTO who FROM juyu.members WHERE clerk_user_id=NEW.actor_id;SELECT * INTO target FROM juyu.members WHERE clerk_user_id=NEW.target_id;
 INSERT INTO juyu.activity_operations VALUES('member:'||NEW.id,NEW.actor_id,coalesce(who.display_name,NEW.actor_id),who.verified_email,'account.update','members',NEW.target_id,coalesce(target.display_name,NEW.target_id),NULL,NEW.finished_at,
 jsonb_build_object('角色',NEW.before_role,'已禁用',NEW.before_disabled),jsonb_build_object('角色',NEW.observed_role,'已禁用',CASE WHEN NEW.kind='disable' THEN NEW.requested_disabled ELSE NEW.before_disabled END)) ON CONFLICT DO NOTHING;RETURN NEW;
END $$;
CREATE TRIGGER activity_member AFTER INSERT OR UPDATE ON juyu.member_operations FOR EACH ROW EXECUTE FUNCTION juyu.activity_member_trigger();
CREATE FUNCTION juyu.activity_fragment_trigger() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,juyu AS $$
DECLARE who juyu.members;prior jsonb;
BEGIN
 SELECT * INTO who FROM juyu.members WHERE clerk_user_id=NEW.created_by;
 SELECT jsonb_build_object('标题',title,'内容块',blocks) INTO prior FROM juyu.reusable_fragments WHERE family_id=NEW.family_id AND version<NEW.version ORDER BY version DESC LIMIT 1;
 INSERT INTO juyu.activity_operations VALUES('fragment:'||NEW.id,NEW.created_by,coalesce(who.display_name,NEW.created_by),who.verified_email,'document.fragment','documents',NEW.id::text,NEW.title,NULL,NEW.created_at,prior,jsonb_build_object('标题',NEW.title,'内容块',NEW.blocks));RETURN NEW;
END $$;
CREATE TRIGGER activity_fragment AFTER INSERT ON juyu.reusable_fragments FOR EACH ROW EXECUTE FUNCTION juyu.activity_fragment_trigger();
CREATE FUNCTION juyu.activity_announcement_trigger() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,juyu AS $$
DECLARE who juyu.members;prior jsonb;
BEGIN
 SELECT * INTO who FROM juyu.members WHERE clerk_user_id=NEW.changed_by;SELECT config INTO prior FROM juyu.announcement_versions WHERE notification_id=NEW.notification_id AND revision=NEW.revision-1;
 INSERT INTO juyu.activity_operations VALUES('announcement:'||NEW.notification_id||':'||NEW.revision,NEW.changed_by,coalesce(who.display_name,NEW.changed_by),who.verified_email,'settings.update','system',NEW.notification_id::text,coalesce(NEW.config->>'title','公告'),NULL,NEW.changed_at,prior,NEW.config);RETURN NEW;
END $$;
CREATE TRIGGER activity_announcement AFTER INSERT ON juyu.announcement_versions FOR EACH ROW EXECUTE FUNCTION juyu.activity_announcement_trigger();
REVOKE ALL ON FUNCTION juyu.activity_member_trigger(),juyu.activity_fragment_trigger(),juyu.activity_announcement_trigger() FROM PUBLIC;
CREATE INDEX activity_operations_target ON juyu.activity_operations(target_id,at DESC,id DESC);
-- Old evidence is projected with only the metadata that was actually retained.
INSERT INTO juyu.activity_operations
SELECT 'purge:'||r.document_id,r.actor_id,coalesce(m.display_name,r.actor_id),m.verified_email,'document.permanent-delete','documents',r.document_id,r.title,NULL,r.deleted_at,NULL,NULL
FROM juyu.deletion_receipts r LEFT JOIN juyu.members m ON m.clerk_user_id=r.actor_id ON CONFLICT DO NOTHING;
INSERT INTO juyu.activity_operations
SELECT 'upload:'||e.id,e.actor_id,coalesce(m.display_name,e.actor_id),m.verified_email,CASE WHEN e.status='ready' THEN 'media.upload' ELSE 'media.'||e.status END,'media',e.asset_id::text,a.filename,NULL,e.at,NULL,jsonb_build_object('文件名',a.filename,'类型',a.mime_type,'字节',a.byte_size,'状态',e.status)
FROM juyu.upload_events e JOIN juyu.assets a ON a.id=e.asset_id LEFT JOIN juyu.members m ON m.clerk_user_id=e.actor_id ON CONFLICT DO NOTHING;
INSERT INTO juyu.activity_operations
SELECT 'member:'||o.id,o.actor_id,coalesce(m.display_name,o.actor_id),m.verified_email,'account.update','members',o.target_id,coalesce(target.display_name,o.target_id),NULL,o.finished_at,jsonb_build_object('角色',o.before_role,'已禁用',o.before_disabled),jsonb_build_object('角色',o.observed_role,'已禁用',CASE WHEN o.kind='disable' THEN o.requested_disabled ELSE o.before_disabled END)
FROM juyu.member_operations o LEFT JOIN juyu.members m ON m.clerk_user_id=o.actor_id LEFT JOIN juyu.members target ON target.clerk_user_id=o.target_id WHERE o.status='applied' ON CONFLICT DO NOTHING;

CREATE INDEX activity_visits_recent ON juyu.activity_visits(started_at DESC,id DESC);
CREATE INDEX activity_sessions_recent ON juyu.activity_sessions(created_at DESC,session_key);
