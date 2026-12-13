/** Local-only download helper for results captured through a managed browser. */
const field=document.getElementById('measurement-data') as HTMLTextAreaElement;
const link=document.getElementById('download-results') as HTMLAnchorElement;
let url='';
document.getElementById('prepare-export')!.addEventListener('click',()=>{
 try{const data=JSON.parse(field.value);if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}));link.href=url;link.hidden=false;document.getElementById('status')!.textContent='JSON pronto, nessun invio remoto.';}
 catch{document.getElementById('status')!.textContent='JSON non valido.';link.hidden=true;}
});
window.addEventListener('pagehide',()=>{if(url)URL.revokeObjectURL(url);});
