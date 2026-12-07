import {activityVisit} from '../../../../server/activity/application';
import {activityResponse,activityInput} from '../../../../server/activity/http';
export const dynamic='force-dynamic';
export async function POST(request:Request){return activityResponse(async()=>activityVisit(await activityInput(request)));}
