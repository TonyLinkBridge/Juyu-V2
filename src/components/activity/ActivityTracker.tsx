'use client';
import {useEffect,useRef} from 'react';
import {useSession} from '@clerk/nextjs';
import {usePathname,useSearchParams} from 'next/navigation';
import {startActivityTracking} from '../../activity/browser';
export function ActivityTracker(){
 const pathname=usePathname(),params=useSearchParams(),{session,isLoaded}=useSession();
 const signature=(isLoaded?(session?.id??'signed-out'):'loading')+':'+pathname+'?'+params.toString();
 const state=useRef<{tracker:ReturnType<typeof startActivityTracking>;signature:string;stop?:ReturnType<typeof setTimeout>}|null>(null);
 useEffect(()=>{
  if(!isLoaded)return;
  if(state.current?.stop)clearTimeout(state.current.stop);
  if(!state.current)state.current={tracker:startActivityTracking(),signature:''};
  if(state.current.signature!==signature){state.current.signature=signature;void state.current.tracker.navigate(pathname);}
  return()=>{const current=state.current;if(current)current.stop=setTimeout(()=>{current.tracker.stop();if(state.current===current)state.current=null;},0);};
 },[signature,pathname,isLoaded]);
 return null;
}
