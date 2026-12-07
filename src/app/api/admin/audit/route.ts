import {activityPage} from '../../../../server/activity/application';
import {activityQuery,activityResponse} from '../../../../server/activity/http';
export const dynamic='force-dynamic';
export async function GET(request:Request){return activityResponse(()=>activityPage(activityQuery(new URL(request.url).searchParams)));}
