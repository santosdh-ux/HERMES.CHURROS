(function(){
function show(m){var ld=document.getElementById('loader');if(ld)ld.className='';var l=document.getElementById('login'),d=document.getElementById('app');
if(l&&!l.hidden)return;
if(d&&!d.innerHTML.trim())d.innerHTML='<div style="padding:16px;font:15px sans-serif;max-width:600px;margin:auto"><b>Erro ao iniciar o app</b><br><br>'+String(m).replace(/[<>&]/g,' ')+'<br><br>Tire um print desta tela e envie para quem faz a manutencao.</div>'}
window.addEventListener('error',function(e){var t=e.target;show(t&&(t.src||t.href)?'Arquivo nao encontrado: '+(t.src||t.href):e.message)},true);
window.addEventListener('unhandledrejection',function(e){show((e.reason&&e.reason.message)||e.reason)});
})();
