import {requireMediaOrigin} from '../../../../../server/media/upload';
import {activityExport} from '../../../../../server/activity/application';
import {activityCsv,activityQuery,activityResponse,activityHeaders} from '../../../../../server/activity/http';
export const dynamic='force-dynamic';
export async function GET(request:Request){return activityResponse(async()=>{if(request.headers.has('origin')||request.headers.get('sec-fetch-site')==='cross-site')requireMediaOrigin(request,process.env.APP_ORIGIN);return new Response(activityCsv(await activityExport(activityQuery(new URL(request.url).searchParams))),{headers:{...activityHeaders,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="juyu-activity.csv"'}});});}
