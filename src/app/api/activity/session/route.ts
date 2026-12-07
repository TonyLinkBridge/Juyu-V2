import {observeActivitySession} from '../../../../server/activity/application';
import {activityResponse} from '../../../../server/activity/http';
import {requireMediaOrigin} from '../../../../server/media/upload';
export const dynamic='force-dynamic';
export async function POST(request:Request){return activityResponse(async()=>{requireMediaOrigin(request,process.env.APP_ORIGIN);if(new URL(request.url).search)throw Error('INVALID_INPUT');return observeActivitySession(request);});}
