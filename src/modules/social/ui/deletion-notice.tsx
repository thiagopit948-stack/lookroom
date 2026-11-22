'use client';
import {useEffect,useState} from 'react';
export function DeletionNotice(){
  const [message,setMessage]=useState('');
  useEffect(()=>{
    const receive=(e:Event)=>setMessage(String((e as CustomEvent).detail));
    window.addEventListener('lookroom:look-deleted',receive);
    return ()=>window.removeEventListener('lookroom:look-deleted',receive);
  },[]);
  return <p role="status">{message}</p>;
}
