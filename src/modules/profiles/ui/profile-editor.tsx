'use client';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Pencil } from 'lucide-react';

type Source = File | 'remove' | null;
function ImagePicker({label,initial,value,change,disabled,kind}:{
  kind:'avatar'|'banner';
  label:string; initial:string|undefined; value:Source; change:(value:Source)=>void; disabled:boolean;
}) {
  const [url,setUrl] = useState('');
  const [position,setPosition] = useState(50);
  useEffect(()=>()=>{if(url) URL.revokeObjectURL(url);},[url]);
  const src = value instanceof File ? url : value==='remove' ? undefined : initial;
  return <div className="pd-picker" data-kind={kind}><label>{label}
    <input type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled}
      onChange={e=>{const file=e.currentTarget.files?.[0];if(file){setPosition(50);setUrl(URL.createObjectURL(file));change(file);}e.currentTarget.value='';}}/></label>
    {src && <><Image unoptimized src={src} alt={'Prévia de '+label} width={320} height={kind==='avatar'?320:80}
      style={{objectPosition:position+'% '+position+'%'}}/>
      {value instanceof File && <label>Posição do recorte do {label.toLowerCase()}
        <input type="range" min="0" max="100" name={kind+'Position'} value={position} onChange={e=>setPosition(e.target.valueAsNumber)}/>
      </label>}
      <button type="button" disabled={disabled} onClick={()=>change('remove')}>Remover {label.toLowerCase()}</button></>}
  </div>;
}

export function ProfileEditor({owner,name,bio,revision,avatar,banner,mediaReady}:{
  owner:string;name:string;bio:string;revision:string;avatar:string|undefined;banner:string|undefined;mediaReady:boolean;
}) {
  const router=useRouter();
  const [editing,edit]=useState(false);
  const [baseRevision,setRevision]=useState(revision);
  const [displayName,setName]=useState(name);
  const [about,setBio]=useState(bio);
  const [photo,setPhoto]=useState<Source>(null);
  const [cover,setCover]=useState<Source>(null);
  const [busy,setBusy]=useState(false);
  const [message,notify]=useState('');
  function start(){
    setRevision(revision);setName(name);setBio(bio);setPhoto(null);setCover(null);notify('');edit(true);
  }
  return <section className="pd-editor">
    {!editing ? <button className="pd-more" onClick={start}><Pencil size={16}/> Editar perfil</button> :
      <form className="pd-card pd-form" onSubmit={async e=>{
        e.preventDefault();if(busy)return;
        const form=new FormData(e.currentTarget);
        form.set('displayName',displayName);form.set('bio',about);form.set('revision',baseRevision);
        if(photo)form.set('avatar',photo);if(cover)form.set('banner',cover);
        const files=[photo,cover].filter((item):item is File=>item instanceof File);
        if(files.some(file=>file.size>3*1024*1024)||files.reduce((sum,file)=>sum+file.size,0)>3_990_000){
          notify('Use até 3 MiB por imagem e menos de 4 MB por envio. Você pode salvar uma por vez.');return;
        }
        setBusy(true);
        try {
          const response=await fetch('/api/perfil/'+owner,{method:'POST',body:form});
          const data=await response.json();
          notify(data.message);
          if(response.ok && data.ok){edit(false);router.refresh();}
        } catch {notify('Falha de conexão. Suas alterações continuam no editor.');}
        finally {setBusy(false);}
      }}>
      <fieldset disabled={busy}><legend>Editar perfil</legend>
        <label>Nome de exibição<input required minLength={2} maxLength={40} value={displayName} onChange={e=>setName(e.target.value)}/></label>
        <label>Biografia<textarea maxLength={280} value={about} onChange={e=>setBio(e.target.value)}/></label>
        <section aria-label="Prévia do perfil" className="pd-preview"><strong>{displayName}</strong><p>{about}</p></section>
        <div className="pd-pickers"><ImagePicker kind="avatar" label="Avatar" initial={avatar} value={photo} change={setPhoto} disabled={!mediaReady}/>
        <ImagePicker kind="banner" label="Banner" initial={banner} value={cover} change={setCover} disabled={!mediaReady}/></div>
        {!mediaReady && <small>A edição de imagens aguarda a atualização do banco.</small>}
        <div className="pd-actions"><button className="pd-create">{busy?'Salvando…':'Salvar perfil'}</button>
          <button type="button" onClick={()=>{edit(false);notify('');}}>Cancelar</button></div>
      </fieldset></form>}
    <p role="status">{message}</p>
  </section>;
}
