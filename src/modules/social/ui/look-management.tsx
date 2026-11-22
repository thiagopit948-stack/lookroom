'use client';
import {useEffect, useId, useRef, useState} from 'react';
import { Ellipsis, Pencil, Trash2 } from 'lucide-react';
import {useRouter} from 'next/navigation';
import {validateManualLookDraft} from '../domain/look-editor';

export function LookManagement({id,caption,tags}:{id:string;caption:string;tags:readonly string[]}) {
  const router=useRouter();
  const menuId = useId();
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [mode,setMode]=useState<'view'|'edit'|'delete'>('view');
  const [text,setText]=useState('');
  const [description,setDescription]=useState('');
  const [hashtags,setTags]=useState('');
  const [busy,setBusy]=useState(false);
  const [message,notify]=useState('');
  useEffect(() => {
    if (mode !== 'view') {
      menu.current?.hidePopover();
      dialog.current?.showModal();
      if (mode === 'delete') cancel.current?.focus();
    } else if (dialog.current?.open) {
      dialog.current.close();
      trigger.current?.focus();
    }
  }, [mode]);
  function edit(){
    const [first,...rest]=caption.split('\n\n');
    setText(first??'');setDescription(rest.join('\n\n'));setTags(tags.join(' '));notify('');setMode('edit');
  }
  async function save(){
    const deleting=mode==='delete';
    const draft=validateManualLookDraft({caption:text,description,hashtags});
    if(!deleting && !draft.success){notify(draft.error.issues[0]!.message);return;}
    setBusy(true);
    try{
      const response=await fetch('/api/looks/'+id,deleting ? {method:'DELETE'} :
        {method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({caption:draft.data?.caption,tags:draft.data?.tags})});
      const result=await response.json();
      notify(result.message || Object.values(result.fieldErrors??{}).join(' ') || 'Falha ao salvar.');
      if(response.ok && result.ok){
        if(deleting)window.dispatchEvent(new CustomEvent('lookroom:look-deleted',{detail:result.message}));
        setMode('view');router.refresh();
      }
    }catch{notify('Falha na conexão. Confira a publicação antes de tentar novamente.');}
    finally{setBusy(false);}
  }
  return <div className="pd-post-tools">
    <button ref={trigger} type="button" className="pd-menu-trigger" aria-label="Opções da publicação" popoverTarget={menuId}><Ellipsis aria-hidden="true"/></button>
    <div ref={menu} id={menuId} popover="auto" className="pd-post-menu" role="group" aria-label="Ações da publicação"
      onBlur={event=>{if(event.relatedTarget && !event.currentTarget.contains(event.relatedTarget) && event.relatedTarget !== trigger.current) event.currentTarget.hidePopover();}}>
      <button onClick={edit}><Pencil/> Editar publicação</button>
      <button onClick={()=>{notify('');setMode('delete');}}><Trash2/> Excluir publicação</button>
    </div>
    <dialog ref={dialog} className="pd-detail pd-mutation" aria-label={mode==='edit'?'Editar publicação':'Excluir publicação'}
      onCancel={event=>{event.preventDefault();if(!busy){notify('');setMode('view');}}}>
    {mode !== 'view' &&
    <fieldset disabled={busy} className="pd-form">{mode==='edit'? <>
      <legend>Editar look</legend>
      <label>Legenda<textarea value={text} maxLength={1000} onChange={e=>setText(e.target.value)}/></label>
      <label>Descrição<textarea value={description} maxLength={1000} onChange={e=>setDescription(e.target.value)}/></label>
      <label>Hashtags<input value={hashtags} onChange={e=>setTags(e.target.value)}/></label>
    </>:<legend>Excluir este look permanentemente? Essa ação não pode ser desfeita.</legend>}
    <div className="pd-actions"><button className="pd-create" onClick={save}>{busy?'Aguarde…':mode==='delete'?'Confirmar exclusão':'Salvar alterações'}</button>
    <button ref={cancel} onClick={()=>{setMode('view');notify('');}}>Cancelar</button></div></fieldset>}
    <p role="status">{message}</p></dialog>
    {mode==='view' && message && <p className="pd-action-status" role="status">{message}</p>}</div>;
}
