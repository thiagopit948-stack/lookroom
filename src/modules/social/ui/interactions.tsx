'use client';
import {useState,useTransition} from 'react';
import {useRouter} from 'next/navigation';
import {Heart} from 'lucide-react';

async function send(body:object){
  const response=await fetch('/api/social/interacoes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!response.ok) throw new Error('Interação indisponível.');
  return response.json();
}

export function LikeButton({post,initial,ranked=false}:{ranked?:boolean;post:string;initial:{liked:boolean;total:number}}){
  const [state,set]=useState(initial);
  const [busy,setBusy]=useState(false);
  const [error,notify]=useState('');
  const router=useRouter();
  return <div className="pd-reaction"><button type="button" aria-label={state.liked?'Descurtir':'Curtir'} aria-pressed={state.liked} disabled={busy}
    onClick={async()=>{
      if(busy)return;
      const desired=!state.liked;
      setBusy(true);notify('');set({liked:desired,total:state.total+(desired?1:-1)});
      try {
        const result=await send({kind:'like',post,desired});
        if(!result || typeof result.liked!=='boolean' || !Number.isSafeInteger(result.total)) throw new Error();
        set(ranked ? {liked:result.liked,total:state.total+Number(result.liked)-Number(state.liked)} : result);router.refresh();
      } catch {set(state);notify('Não foi possível confirmar a curtida.');router.refresh();}
      finally {setBusy(false);}
    }}><Heart aria-hidden="true" fill={state.liked?'currentColor':'none'}/> <span aria-live="polite">{state.total}</span></button>{ranked && <small> Curtidas na sua audiência</small>}
    {error && <small role="status">{error}</small>}</div>;
}

type Status='none'|'pending'|'accepted';
export function FollowControls({handle,status,request=false,onFollow}:{handle:string;status:Status;request?:boolean;onFollow?:(message:string)=>void}){
  const [busy,start]=useTransition();
  const [error,notify]=useState('');
  const router=useRouter();
  function act(action:string){
    notify('');
    start(async()=>{
      try{
        const result=await send({kind:'follow',handle,action});
        if(action==='follow') onFollow?.(result.status==='pending' ? 'Solicitação enviada para @'+handle :
          result.status==='accepted' ? 'Você está seguindo @'+handle : 'Ação registrada para @'+handle);
        router.refresh();
      }
      catch{notify('Não foi possível confirmar a alteração.');router.refresh();}
    });
  }
  return <div className="pd-follow">
    {request ? <><span>@{handle}</span><button disabled={busy} onClick={()=>act('accept')}>Aceitar</button>
      <button disabled={busy} onClick={()=>act('decline')}>Recusar</button></> :
      <button disabled={busy} onClick={()=>act(status==='none'?'follow':'withdraw')}
        aria-label={status==='accepted'?'Seguindo · deixar de seguir':status==='pending'?'Solicitado · cancelar solicitação':'Seguir'}
        title={status==='accepted'?'Deixar de seguir':status==='pending'?'Cancelar solicitação':'Seguir'}>
        {status==='accepted'?'Seguindo':status==='pending'?'Solicitado':'Seguir'}</button>}
    {error && <small role="status">{error}</small>}
  </div>;
}
