import './style.css';
import {startView} from './src/view/desktop.ts';

export function mount(host){
 const {make}=host.ui,body=make('div','window-content gravity-pinball-app'),status=make('div','app-status','Loading Gravity Pinball…'),controller=new AbortController();
 body.append(status);
 const mountedSession=host.session?.();
 let disposed=false,view=null;
 const abort=()=>controller.abort(host.signal?.reason||'View removed');
 host.signal?.addEventListener('abort',abort,{once:true});
 if(host.signal?.aborted)abort();
 queueMicrotask(()=>{
  void Promise.resolve().then(async()=>{
   if(disposed||controller.signal.aborted)return;
   if(host.session?.()!==mountedSession)throw Error('The workspace changed. Reopen this game.');
   const candidate=await startView(host,controller.signal);
   if(disposed||controller.signal.aborted){candidate.dispose();return;}
   view=candidate;body.replaceChildren(view.element);
  }).catch(error=>{if(!disposed&&body.isConnected)status.textContent='Could not start Gravity Pinball: '+error.message;});
 });
 return {element:body,dispose(){if(disposed)return;disposed=true;host.signal?.removeEventListener('abort',abort);controller.abort();view?.dispose();view=null;}};
}
