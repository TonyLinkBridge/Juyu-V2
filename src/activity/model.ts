export const activityViews=['operations','logins','visits'] as const;
export const categories=['all','documents','media','members','security','system'] as const;
export function activityQuery(p:URLSearchParams){
 const allowed=['format','q','range','category','limit','offset','view','employee','from','to'];
 if([...p.keys()].some(k=>!allowed.includes(k)||p.getAll(k).length!==1))throw Error('INVALID_INPUT');
 const view=p.get('view')??'operations',category=p.get('category')??'all',range=p.get('range')??'7d',q=(p.get('q')??'').trim(),employee=p.get('employee')??'';
 const integer=(key:string,fallback:number,max:number)=>{const s=p.get(key)??String(fallback);if(!/^\d+$/.test(s)||Number(s)>max||key==='limit'&&Number(s)<1)throw Error('INVALID_INPUT');return Number(s);};
 const from=p.get('from')??'',to=p.get('to')??'';
 const date=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
 if(!activityViews.includes(view as typeof activityViews[number])||!categories.includes(category as typeof categories[number])||!['24h','7d','30d'].includes(range)||q.length>200||employee.length>200||from&&!date(from)||to&&!date(to)||from&&to&&from>to)throw Error('INVALID_INPUT');
 return {view,category,range,q,employee,from,to,limit:integer('limit',8,100),offset:integer('offset',0,100000)};
}
const pages:Record<string,string>={
 '/help-centre':'资料库首页','/help-centre/library':'知识文章','/help-centre/reference':'Reference 速查','/help-centre/qa':'Q&A 问答','/help-centre/ops':'OPS Internal','/help-centre/favorites':'我的收藏','/help-centre/recent':'最近浏览','/help-centre/changelog':'内容更新','/help-centre/forms':'资料库表单','/help-centre/pdf':'PDF',
 '/admin/access-denied':'访问受限','/admin/developers':'开发者工具','/admin/developers/overview':'开发者概览','/admin/developers/api-keys':'API Keys 管理','/admin/developers/webhooks':'Webhooks 管理','/admin/developers/events-logs':'技术事件日志','/admin':'内容管理','/admin/editor':'编辑文章','/admin/review':'二审处理','/admin/review/manage':'内容工作台','/admin/review/publish':'安排发布','/admin/media':'媒体文件','/admin/members':'成员与权限','/admin/analytics':'使用分析','/admin/feedback':'文章反馈','/admin/availability':'归档资料','/admin/trash':'回收站','/admin/history':'历史记录','/admin/forms':'表单提交记录','/admin/announcements':'公告管理','/admin/activity':'操作记录',
 ...Object.fromEntries(Object.entries({categories:'分类设置',features:'功能开关',navigation:'导航设置',fields:'自定义字段',forms:'自定义表单',history:'设置变更记录'}).map(([key,label])=>['/admin/settings/'+key,label]))
};
export function trackedPage(value:string):{path:string;label:string}|null{
 if(typeof value!=='string'||value.length>4000||!value.startsWith('/')||value.startsWith('//')||value.includes('\\'))return null;
 const raw=value.split(/[?#]/)[0];let path:string;try{path=raw.split('/').map(s=>encodeURIComponent(decodeURIComponent(s))).join('/');}catch{return null;}
 if(pages[path])return {path,label:pages[path]};
 const m=path.match(/^\/(help-centre\/(articles|ops|categories|forms)|admin\/forms)\/([^/]+)$/);
 if(!m)return null;
 const id=decodeURIComponent(m[3]);if(id==='.'||id==='..'||/[\x00-\x1f/\\?#]/.test(id)||[...id].length>(m[2]==='articles'||m[2]==='ops'?250:200))return null;
 return {path,label:m[2]==='articles'?'知识文章':m[2]==='ops'?'OPS Internal':m[2]==='categories'?'分类':'表单'};
}
export function csvCell(value:unknown){let s=value==null?'':String(value);if(/^[\s\uFEFF]*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
