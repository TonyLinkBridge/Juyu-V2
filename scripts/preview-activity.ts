import {activityPreview} from '../tests/helpers/activity-preview.ts';
const preview=await activityPreview(3226);
console.log('Local synthetic UI preview only: '+preview.origin+'/__fixture/as/super');
console.log('Real Clerk login is NOT connected. No production database, storage or notifications are used.');
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>{void preview.close().then(()=>process.exit());});
