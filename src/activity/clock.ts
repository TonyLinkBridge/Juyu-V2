/** Monotonic active time. A suspended timer never adds its unobserved gap. */
export class ActiveClock {
 total=0;private previous:number|null=null;private lastActivity=-Infinity;
 private visible=false;private focused=false;private lease=false;
 private idleMs:number;
 constructor(idleMs=60000){this.idleMs=idleMs;}
 tick(now:number){if(this.previous!==null){const gap=now-this.previous;if(gap>=0&&gap<=5000&&this.visible&&this.focused&&this.lease)this.total+=Math.max(0,Math.min(now,this.lastActivity+this.idleMs)-this.previous);}this.previous=now;return this.total;}
 state(now:number,value:Partial<{visible:boolean;focused:boolean;lease:boolean}>){this.tick(now);if(value.visible!==undefined)this.visible=value.visible;if(value.focused!==undefined)this.focused=value.focused;if(value.lease!==undefined)this.lease=value.lease;}
 activity(now:number){this.tick(now);this.lastActivity=now;}
 active(now:number){return this.visible&&this.focused&&now-this.lastActivity<this.idleMs;}
}
