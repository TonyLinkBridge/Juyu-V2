export const auditCategories={all:'全部',documents:'文档',media:'图片',members:'成员权限',security:'账号安全',system:'站点维护'};
export const auditActions={
 'document.create':'新建了文档','document.save':'保存了草稿','document.publish':'发布了文档','document.unpublish':'撤下了文档','document.trash':'将文档移到回收站','document.restore-trash':'从回收站恢复了文档','document.restore-history':'恢复了历史版本','document.permanent-delete':'永久删除了文档','document.translation-review':'核对了译文',
 'media.upload':'上传了图片','account.invite':'开设了账号','account.activate':'激活了账号','account.update':'修改了成员权限','account.reset-link':'生成了密码重设链接','account.login':'登录了知识库','account.logout':'退出了登录','account.profile':'更新了自己的资料','account.avatar':'更新了自己的头像','account.avatar-remove':'移除了自己的头像','account.password':'修改了自己的密码','mcp.issue':'创建了 MCP 只读令牌','mcp.revoke':'撤销了 MCP 令牌',
 'account.preferences':'更新了自己的偏好设置','account.mfa-enable':'启用了双重验证','account.mfa-disable':'关闭了双重验证','account.mfa-recovery':'重新生成了恢复码','account.idle-policy':'修改了闲置退出时间','account.session-revoke':'撤销了一条登录','account.sessions-revoke':'撤销了其他登录',
 'section.create':'新建了栏目','section.delete':'删除了栏目并保留文章','section.restore':'恢复了栏目','directory.create':'新建了目录','directory.delete':'删除了目录并保留文章','directory.restore':'恢复了目录','section.update':'修改了栏目','settings.update':'更新了站点设置','backup.export':'导出了内容备份','backup.preview':'检查了恢复文件','backup.restore':'恢复了内容备份','audit.export':'导出了操作记录','model.update':'更新了模型配置','mail.configure':'更新了邮件服务配置','account.local-preview-cleanup':'清理了本地测试账号'
};

export function activityDate(value=new Date()){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit'}).format(value);}

/** Keep the actor, verb and object separate so the sentence reads once. */
export function activitySummaryParts(event){
 const action=event.actionLabel||auditActions[event.action]||'执行了操作';
 if(event.action==='audit.export')return {action:'导出了',target:event.target?.label||'操作记录'};
 if(event.action==='account.activate'&&event.actor?.id&&event.actor.id===event.target?.id)return {action:'激活了自己的账号',target:''};
 if(['account.login','account.logout','account.password','account.avatar','account.avatar-remove','account.profile','account.local-preview-cleanup','account.preferences','account.mfa-enable','account.mfa-disable','account.mfa-recovery','account.idle-policy','account.session-revoke','account.sessions-revoke'].includes(event.action))return {action,target:''};
 return {action,target:event.target?.label||'名称未记录'};
}
/** Abstract ARC assets are defaults, not portraits or invented account details. */
export function activityAvatar(actor){
 const key=actor?.id||actor?.email;if(!key)return undefined;
 let hash=0;for(const char of key)hash=(Math.imul(hash,31)+char.charCodeAt(0))>>>0;
 return '/brand/arc-activity-avatar-'+hash%4+'.svg';
}
/** Read only the browser/OS identifiers that the saved client actually supplied. */
export function activityClient(userAgent){
 if(!userAgent)return '未记录';
 if(!String(userAgent).includes('/'))return String(userAgent);
 const ua=String(userAgent),browser=[['Edge',/Edg(?:A|iOS)?\/(\d+)/],['Opera',/OPR\/(\d+)/],['Firefox',/(?:Firefox|FxiOS)\/(\d+)/],['Chrome',/(?:Chrome|CriOS)\/(\d+)/],['Safari',/Version\/(\d+).*Safari\//]].map(([name,pattern])=>({name,match:ua.match(pattern)})).find(item=>item.match);
 const os=/Android/.test(ua)?'Android':/iPhone|iPad|iPod/.test(ua)?'iOS':/Windows/.test(ua)?'Windows':/Macintosh|Mac OS X/.test(ua)?'macOS':/Linux/.test(ua)?'Linux':null;
 return [browser?`${browser.name} ${browser.match[1]}`:'其他客户端',os].filter(Boolean).join(' · ');
}
