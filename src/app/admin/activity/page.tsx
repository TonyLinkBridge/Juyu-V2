import {redirect} from 'next/navigation';
import {currentAccountAccess} from '../../../server/authentication/account-clerk';
import {developerAccess} from '../../../server/developers/guard';
import ActivityPage from '../../../components/activity/ActivityPage';
import {activityEnabled} from '../../../config/activity';
export const dynamic='force-dynamic';
export default async function Page(){
 const access=await currentAccountAccess();if(!developerAccess(access))redirect(['signed_out','unconfigured'].includes(access.status)?'/admin/sign-in':access.status==='unavailable'?'/admin/sign-in/error':'/admin/access-denied');
 if(!activityEnabled(process.env))return <main id="main-content" className="admin-data-main"><h1>操作记录与员工日志</h1><p>此功能尚未开放。</p></main>;
 return <main id="main-content" className="admin-data-main"><h1>操作记录与员工日志</h1><ActivityPage/></main>;
}
