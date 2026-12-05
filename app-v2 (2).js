import {initializeApp} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {initializeAuth,indexedDBLocalPersistence,browserLocalPersistence,onAuthStateChanged,signInWithEmailAndPassword,signOut} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {initializeFirestore,persistentLocalCache,persistentMultipleTabManager,doc,collection,getDoc,getDocs,setDoc,deleteDoc,runTransaction,query,where,terminate,clearIndexedDbPersistence} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
const firebaseConfig={
  apiKey:"AIzaSyBeu45N8DXNXbpJ4WY6q13yYV2EQtx3QlQ",
  authDomain:"churros-de-hermes.firebaseapp.com",
  projectId:"churros-de-hermes",
  storageBucket:"churros-de-hermes.firebasestorage.app",
  messagingSenderId:"384625545280",
  appId:"1:384625545280:web:dc0e94782eaaf202e6cfa5"
};

const fbApp=initializeApp(firebaseConfig);
const auth=initializeAuth(fbApp,{persistence:[indexedDBLocalPersistence,browserLocalPersistence]});
const fs=initializeFirestore(fbApp,{localCache:persistentLocalCache({tabManager:persistentMultipleTabManager()})});

/* ========== Utilitários ========== */
const $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const brl=c=>(c/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const toCents=v=>{v=String(v).trim();if(!/^\d+([.,]\d{1,2})?$/.test(v))return null;const[a,b='']=v.replace(',','.').split('.');const r=+a*100+ +(b+'0').slice(0,2);return r>0&&r<=1000000?r:null};
const money=c=>(c/100).toFixed(2).replace('.',',');
const ymd=d=>{d=new Date(d);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const fdt=t=>new Date(t).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const PAY={dinheiro:'Dinheiro',pix:'Pix',credito:'Cartão de crédito',debito:'Cartão de débito'};
const today=()=>ymd(new Date());
const weekStart=()=>{const d=new Date();d.setDate(d.getDate()-((d.getDay()+6)%7));return ymd(d)};
const monthStart=()=>{const d=new Date();return ymd(new Date(d.getFullYear(),d.getMonth(),1))};
let tt;function toast(m,err){const t=$('#toast');t.textContent=m;t.className='on'+(err?' err':'');clearTimeout(tt);tt=setTimeout(()=>t.className='',2800)}

/* ========== Tela de carregamento (escudo) ========== */
const Loader=(()=>{const el=$('#loader');let n=0,hold=true,showT,hideT,failT,shownAt=Date.now();
const vis=()=>el.classList.contains('on');
const bail=()=>{n=0;hold=false;clearTimeout(showT);el.classList.remove('on')};
const check=()=>{if(n>0||hold)return;clearTimeout(showT);clearTimeout(failT);if(!vis())return;clearTimeout(hideT);hideT=setTimeout(()=>el.classList.remove('on'),Math.max(0,350-(Date.now()-shownAt)))};
failT=setTimeout(bail,15000);
function on(){n++;clearTimeout(hideT);clearTimeout(failT);failT=setTimeout(bail,15000);if(!vis()&&n===1){clearTimeout(showT);showT=setTimeout(()=>{if(n>0){shownAt=Date.now();el.classList.add('on')}},120)}}
function off(){n=Math.max(0,n-1);check()}
return{on,off,ready(){hold=false;check()},async run(fn){on();try{return await fn()}finally{off()}}}})();

/* ========== Banco de dados (Firebase Firestore) ========== */
/* Estrutura: users/{uid}/orders, users/{uid}/products, users/{uid}/meta */
const DB=(()=>{let uid;
const ref=(s,k)=>doc(fs,'users',uid,s,k);
return{setUser:u=>uid=u,
all:async s=>(await getDocs(collection(fs,'users',uid,s))).docs.map(d=>d.data()),
orders:async(a,b)=>{const c=[where('createdAt','>=',a)];if(b)c.push(where('createdAt','<',b));return (await getDocs(query(collection(fs,'users',uid,'orders'),...c))).docs.map(d=>d.data())},
get:async(s,k)=>{const x=await getDoc(ref(s,k));return x.exists()?x.data():undefined},
put:(s,v)=>setDoc(ref(s,v.id||v.k),v),
del:(s,k)=>deleteDoc(ref(s,k)),
saveOrder:async o=>{
if(o.num){await setDoc(ref('orders',o.id),o);return o}
await runTransaction(fs,async t=>{const mr=ref('meta','seq'),g=await t.get(mr),n=(g.exists()?g.data().v:0)+1;t.set(mr,{k:'seq',v:n});o.num=n;t.set(ref('orders',o.id),o)});
return o}}})();

/* ========== Estado ========== */
const S={loadedFrom:'',email:'',view:'home',products:[],orders:[],name:'Hermes',modal:null,busy:false,
cart:{items:[],customer:'',pay:'',editId:null,num:null,mn:'',mp:''},
hist:{q:'',from:'',to:''},rep:{from:today(),to:today()}};
const emptyCart=()=>S.cart={items:[],customer:'',pay:'',editId:null,num:null,mn:'',mp:''};
const valid=l=>l.filter(o=>o.status!=='cancelada');
const inR=(o,f,t)=>{const k=ymd(o.createdAt);return(!f||k>=f)&&(!t||k<=t)};
const qtyN=o=>o.items.reduce((s,i)=>s+(+i.qty||0),0);
function stats(list){const v=valid(list),r={rev:0,n:v.length,qty:0,prods:{},pays:{dinheiro:0,pix:0,credito:0,debito:0}};
v.forEach(o=>{r.rev+=o.total;r.qty+=qtyN(o);r.pays[o.pay]=(r.pays[o.pay]||0)+o.total;o.items.forEach(i=>r.prods[i.name]=(r.prods[i.name]||0)+(+i.qty||0))});
r.avg=r.n?Math.round(r.rev/r.n):0;return r}
const cartTotal=()=>S.cart.items.reduce((s,i)=>s+i.price*i.qty,0);

/* ========== Ícones e navegação ========== */
const IC={home:'<path d="M3 11l9-8 9 8M5 10v10h14V10"/>',new:'<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',list:'<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',chart:'<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',gear:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>'};
const NAV=[['home','Início'],['new','Nova Comanda'],['list','Comandas'],['chart','Relatórios'],['gear','Configurações']];

/* ========== Telas ========== */
function rowHtml(o){const c=o.status==='cancelada';
return `<div class="ord ${c?'cancel':''}" data-act="open" data-id="${esc(o.id)}"><div><b>#${esc(o.num)}</b> ${esc(o.customer||'Sem nome')}${c?'<span class="tag c">Cancelada</span>':''}<small>${fdt(o.createdAt)} · ${qtyN(o)} item(ns) · ${PAY[o.pay]}</small></div><div class="t">${brl(o.total)}</div></div>`}

function vHome(){const h=new Date().getHours(),g=h<12?'Bom dia':h<18?'Boa tarde':'Boa noite';
const l=S.orders.filter(o=>inR(o,today(),today())),s=stats(l);
const rec=[...S.orders].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,6);
return `<div class="brand"><i></i>Churros do Hermes</div><h1>${g}, ${esc(S.name)}</h1>
<div class="card hero"><h2>Faturamento de hoje</h2><div class="big">${brl(s.rev)}</div></div>
<div class="grid"><div class="card"><div class="k">Comandas</div><div class="v">${s.n}</div></div><div class="card"><div class="k">Churros vendidos</div><div class="v">${s.qty}</div></div><div class="card" style="grid-column:span 2"><div class="k">Ticket médio</div><div class="v">${brl(s.avg)}</div></div></div>
<button class="btn big" data-act="nav" data-id="new" style="margin-bottom:14px">Nova Comanda</button>
<div class="card"><h2>Vendas recentes</h2>${rec.map(rowHtml).join('')||'<p class="mu">Nenhuma venda registrada ainda.</p>'}</div>`}

function vNew(){const c=S.cart,tot=cartTotal();
const q=id=>(c.items.find(i=>i.pid===id)||{qty:0}).qty;
return `<h1>${c.editId?'Editar comanda #'+c.num:'Nova comanda'}</h1>
<div class="card"><label>Cliente (opcional)</label><input id="cust" maxlength="80" value="${esc(c.customer)}" placeholder="Nome do cliente" autocomplete="off"></div>
<div class="card"><h2>Cardápio</h2><div class="menu">${S.products.map(p=>`<div class="prod"><div><b>${esc(p.name)}</b><span>${brl(p.price)}</span></div><div class="step"><button data-act="dec" data-id="${esc(p.id)}">&minus;</button><em>${q(p.id)}</em><button data-act="inc" data-id="${esc(p.id)}">+</button></div></div>`).join('')||'<p class="mu">Nenhum produto. Cadastre em Configurações.</p>'}</div></div>
<div class="card"><h2>Item manual</h2><div class="row"><input id="mn" maxlength="60" placeholder="Nome" value="${esc(c.mn)}"><input id="mp" inputmode="decimal" placeholder="Preço" value="${esc(c.mp)}"><button class="btn" data-act="addm">Incluir</button></div></div>
<div class="card"><h2>Resumo</h2>${c.items.map((i,x)=>`<div class="line"><div>${esc(i.name)}<br><small>${esc(i.qty)} x ${brl(i.price)}</small></div><div>${brl(i.price*i.qty)} <button class="x" data-act="rm" data-id="${x}" aria-label="Remover">&times;</button></div></div>`).join('')||'<p class="mu">Nenhum item adicionado.</p>'}<div class="total"><span>Total</span><b>${brl(tot)}</b></div></div>
<div class="card"><h2>Pagamento</h2><div class="seg">${Object.entries(PAY).map(([k,v])=>`<button class="${c.pay===k?'on':''}" data-act="pay" data-id="${k}">${v}</button>`).join('')}</div></div>
<button class="btn big" data-act="save">${c.editId?'Salvar alterações':'Salvar Comanda'}</button>
${c.editId?'<button class="btn ghost big" style="margin-top:10px" data-act="canceledit">Descartar edição</button>':''}`}

function histList(){const h=S.hist,q=h.q.trim().toLowerCase();
const l=S.orders.filter(o=>inR(o,h.from,h.to)&&(!q||String(o.num)===q.replace('#','')||(o.customer||'').toLowerCase().includes(q))).sort((a,b)=>b.num-a.num);
return l.map(rowHtml).join('')||'<p class="mu">Nenhuma comanda encontrada.</p>'}
function vList(){const h=S.hist;
return `<h1>Comandas</h1><div class="card"><input id="hq" placeholder="Buscar por número ou cliente" value="${esc(h.q)}" style="margin-bottom:10px"><div class="row"><div style="flex:1"><label>De</label><input type="date" id="hf" value="${h.from}"></div><div style="flex:1"><label>Até</label><input type="date" id="ht" value="${h.to}"></div></div></div><div class="card" id="hl">${histList()}</div>${S.hist.from?'':`<p class="mu" style="font-size:13px">Mostrando os últimos ${WIN} dias. Para ver comandas mais antigas, escolha uma data em "De".</p>`}`}

function vRep(){const r=S.rep,t=today(),d=stats(S.orders.filter(o=>inR(o,t,t))),w=stats(S.orders.filter(o=>inR(o,weekStart(),t))),m=stats(S.orders.filter(o=>inR(o,monthStart(),t)));
const p=stats(S.orders.filter(o=>inR(o,r.from,r.to))),top=Object.entries(p.prods).sort((a,b)=>b[1]-a[1]).slice(0,8),mx=top.length?top[0][1]:1;
return `<h1>Relatórios</h1>
<div class="grid"><div class="card"><div class="k">Hoje</div><div class="v">${brl(d.rev)}</div></div><div class="card"><div class="k">Semana</div><div class="v">${brl(w.rev)}</div></div><div class="card" style="grid-column:span 2"><div class="k">Mês atual</div><div class="v">${brl(m.rev)}</div></div></div>
<div class="card"><h2>Período</h2><div class="chips"><button data-act="rng" data-id="d">Hoje</button><button data-act="rng" data-id="w">Semana</button><button data-act="rng" data-id="m">Mês</button></div>
<div class="row"><div style="flex:1"><label>De</label><input type="date" id="rf" value="${r.from}"></div><div style="flex:1"><label>Até</label><input type="date" id="rt" value="${r.to}"></div></div></div>
<div class="grid"><div class="card"><div class="k">Faturamento</div><div class="v">${brl(p.rev)}</div></div><div class="card"><div class="k">Comandas</div><div class="v">${p.n}</div></div><div class="card"><div class="k">Churros vendidos</div><div class="v">${p.qty}</div></div><div class="card"><div class="k">Ticket médio</div><div class="v">${brl(p.avg)}</div></div></div>
<div class="card"><h2>Produtos mais vendidos</h2>${top.map(([n,q])=>`<div style="margin-bottom:10px"><div class="line" style="border:0;padding:0"><span>${esc(n)}</span><b>${q}</b></div><div class="bar"><i style="width:${q/mx*100}%"></i></div></div>`).join('')||'<p class="mu">Sem vendas no período.</p>'}</div>
<div class="card"><h2>Recebido por forma de pagamento</h2>${Object.entries(PAY).map(([k,v])=>`<div class="line"><span>${v}</span><b>${brl(p.pays[k]||0)}</b></div>`).join('')}<p class="mu" style="font-size:13px;margin:10px 0 0">Comandas canceladas não entram nos relatórios.</p></div>`}

function vSet(){return `<h1>Configurações</h1>
<div class="card"><div class="row"><span class="mu" style="flex:1">${esc(S.email)}</span><button class="btn ghost" data-act="logout">Sair</button></div></div>
<div class="card"><label>Seu nome (saudação)</label><input id="sname" maxlength="40" value="${esc(S.name)}"></div>
<div class="card"><h2>Cardápio</h2>${S.products.map(p=>`<div class="row" style="margin-bottom:8px"><input data-pf="name" maxlength="60" data-id="${esc(p.id)}" value="${esc(p.name)}"><input data-pf="price" data-id="${esc(p.id)}" inputmode="decimal" value="${money(p.price)}" style="flex:1"><button class="x" data-act="delp" data-id="${esc(p.id)}" aria-label="Excluir">&times;</button></div>`).join('')}
<h2 style="margin-top:16px">Novo produto</h2><div class="row"><input id="pn" maxlength="60" placeholder="Nome"><input id="pp" inputmode="decimal" placeholder="Preço" style="flex:1"><button class="btn" data-act="addp">Adicionar</button></div>
<p class="mu" style="font-size:13px">Alterar preços não muda comandas já registradas.</p></div>`}

function mHtml(){const m=S.modal;if(!m)return'';const o=S.orders.find(x=>x.id===m.id);if(!o)return'';
if(m.type==='delete')return `<h1 style="font-size:20px">Excluir comanda #${esc(o.num)}?</h1><p class="mu">A comanda será apagada de vez, não aparece mais no histórico nem nos relatórios, e não dá para desfazer.</p><div class="acts"><button class="btn ghost" data-act="close">Voltar</button><button class="btn" data-act="dodelete" data-id="${esc(o.id)}">Excluir de vez</button></div>`;
if(m.type==='cancel')return `<h1 style="font-size:20px">Cancelar comanda #${esc(o.num)}?</h1><p class="mu">O registro será mantido no histórico, mas não entrará nos relatórios.</p><div class="acts"><button class="btn ghost" data-act="close">Voltar</button><button class="btn" data-act="docancel" data-id="${esc(o.id)}">Cancelar comanda</button></div>`;
const c=o.status==='cancelada';
return `<h1 style="font-size:20px">Comanda #${esc(o.num)}${c?'<span class="tag c">Cancelada</span>':''}</h1><p class="mu" style="margin:0 0 8px">${esc(o.customer||'Sem nome')} · ${fdt(o.createdAt)}</p>
${o.items.map(i=>`<div class="line"><div>${esc(i.name)}<br><small>${esc(i.qty)} x ${brl(i.price)}</small></div><div>${brl(i.price*i.qty)}</div></div>`).join('')}
<div class="total"><span>Total</span><b>${brl(o.total)}</b></div><p class="mu">Pagamento: ${PAY[o.pay]}</p>
<div class="acts">${c?'':`<button class="btn" data-act="edit" data-id="${esc(o.id)}">Editar</button><button class="btn ghost" data-act="askcancel" data-id="${esc(o.id)}">Cancelar</button>`}<button class="btn ghost" data-act="askdelete" data-id="${esc(o.id)}">Excluir</button><button class="btn ghost" data-act="close">Fechar</button></div>`}

/* ========== Renderização ========== */
const VIEWS={home:vHome,new:vNew,list:vList,rep:vRep,set:vSet};
const VMAP={home:'home',new:'new',list:'list',rep:'chart',set:'gear'};
let prev=null;
function render(){const y=scrollY,same=prev===S.view;
$('#app').innerHTML=VIEWS[S.view]();
$('#nav').innerHTML=NAV.map(([i,l],x)=>{const k=Object.keys(VIEWS)[x];return `<button class="${S.view===k?'on':''}" data-act="nav" data-id="${k}"><svg viewBox="0 0 24 24">${IC[i]}</svg>${l}</button>`}).join('');
const m=$('#modal');m.innerHTML=S.modal?`<div class="sheet">${mHtml()}</div>`:'';m.className=S.modal?'on':'';
scrollTo(0,same?y:0);prev=S.view}

/* ========== Ações ========== */
/* Leitura econômica: só os últimos WIN dias são carregados; períodos mais antigos vêm sob demanda */
const WIN=45;
function isoDaysAgo(n){const d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()-n);return d.toISOString()}
async function loadProducts(){S.products=(await DB.all('products')).sort((a,b)=>a.pos-b.pos)}
async function loadOrders(){S.loadedFrom=isoDaysAgo(WIN);S.orders=await DB.orders(S.loadedFrom)}
function upsert(o){S.orders=S.orders.filter(x=>x.id!==o.id).concat(o)}
async function ensureFrom(day){if(!day)return false;const iso=new Date(day+'T00:00:00').toISOString();if(iso>=S.loadedFrom)return false;
try{const old=await DB.orders(iso,S.loadedFrom),ids=new Set(S.orders.map(o=>o.id));old.forEach(o=>{if(!ids.has(o.id))S.orders.push(o)});S.loadedFrom=iso;return true}
catch(e){toast('Não foi possível carregar comandas antigas.',1);return false}}
const A={
logout:async()=>{try{await signOut(auth);await terminate(fs);await clearIndexedDbPersistence(fs)}catch(e){}location.reload()},
nav:id=>{S.view=id;S.modal=null;render()},
inc:id=>{const p=S.products.find(x=>x.id===id),l=S.cart.items.find(i=>i.pid===id);l?(l.qty<999&&l.qty++):S.cart.items.push({pid:id,name:p.name,price:p.price,qty:1});render()},
dec:id=>{const l=S.cart.items.find(i=>i.pid===id);if(!l)return;l.qty--;if(l.qty<=0)S.cart.items=S.cart.items.filter(i=>i!==l);render()},
rm:id=>{S.cart.items.splice(+id,1);render()},
pay:id=>{S.cart.pay=id;render()},
addm:()=>{const c=S.cart,n=c.mn.trim().slice(0,60),p=toCents(c.mp);
if(!n)return toast('Informe o nome do item.',1);if(!p)return toast('Informe um preço válido, ex.: 7,50.',1);
c.items.push({pid:null,name:n,price:p,qty:1});c.mn=c.mp='';render()},
save:async()=>{const c=S.cart;if(S.busy)return;
if(!c.items.length)return toast('Adicione ao menos um item.',1);if(!c.pay)return toast('Selecione a forma de pagamento.',1);if(c.items.length>200)return toast('Máximo de 200 itens por comanda.',1);
S.busy=true;
try{let o;
if(c.editId){o={...S.orders.find(x=>x.id===c.editId)};o.customer=c.customer.trim().slice(0,80);o.items=c.items.map(i=>({...i}));o.pay=c.pay;o.total=cartTotal();o.editedAt=new Date().toISOString()}
else o={id:uid(),num:0,customer:c.customer.trim().slice(0,80),createdAt:new Date().toISOString(),items:c.items.map(i=>({...i})),total:cartTotal(),pay:c.pay,status:'ativa'};
await DB.saveOrder(o);upsert(o);const ed=!!c.editId;emptyCart();S.view=ed?'list':'home';render();toast(ed?`Comanda #${esc(o.num)} atualizada.`:`Comanda #${esc(o.num)} salva com sucesso.`)}
catch(e){toast('Não foi possível salvar. Tente novamente.',1)}
S.busy=false},
canceledit:()=>{emptyCart();S.view='list';render()},
open:id=>{S.modal={type:'detail',id};render()},
close:()=>{S.modal=null;render()},
edit:id=>{const o=S.orders.find(x=>x.id===id);S.cart={items:o.items.map(i=>({...i})),customer:o.customer||'',pay:o.pay,editId:o.id,num:o.num,mn:'',mp:''};S.modal=null;S.view='new';render()},
askcancel:id=>{S.modal={type:'cancel',id};render()},
askdelete:id=>{S.modal={type:'delete',id};render()},
dodelete:async id=>{try{const o=S.orders.find(x=>x.id===id);await DB.del('orders',id);S.orders=S.orders.filter(x=>x.id!==id);S.modal=null;render();toast(`Comanda #${o?esc(o.num):''} excluída.`)}catch(e){console.error('excluir',e);toast('Erro ao excluir: '+(e&&(e.code||e.message)||'desconhecido'),1)}},
docancel:async id=>{try{const o={...S.orders.find(x=>x.id===id),status:'cancelada',canceledAt:new Date().toISOString()};await DB.put('orders',o);upsert(o);S.modal=null;render();toast(`Comanda #${esc(o.num)} cancelada.`)}catch(e){toast('Erro ao cancelar.',1)}},
rng:async id=>{const t=today();S.rep={from:id==='d'?t:id==='w'?weekStart():monthStart(),to:t};await ensureFrom(S.rep.from);render()},
addp:async()=>{const n=$('#pn').value.trim(),p=toCents($('#pp').value);
if(!n)return toast('Informe o nome do produto.',1);if(!p)return toast('Informe um preço válido.',1);
if(S.products.some(x=>x.name.toLowerCase()===n.toLowerCase()))return toast('Esse produto já existe.',1);
await DB.put('products',{id:uid(),name:n,price:p,pos:Date.now()});await loadProducts();render();toast('Produto adicionado.')},
delp:async id=>{await DB.del('products',id);S.cart.items.forEach(i=>{if(i.pid===id)i.pid=null});await loadProducts();render();toast('Produto removido do cardápio.')}
};
['save','docancel','dodelete','rng','addp','delp'].forEach(k=>{const f=A[k];A[k]=(...a)=>Loader.run(()=>f(...a))});
document.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(b&&A[b.dataset.act])A[b.dataset.act](b.dataset.id)});
$('#modal').addEventListener('click',e=>{if(e.target.id==='modal')A.close()});
document.addEventListener('input',e=>{const t=e.target,c=S.cart;
if(t.id==='cust')c.customer=t.value;else if(t.id==='mn')c.mn=t.value;else if(t.id==='mp')c.mp=t.value;
else if(t.id==='hq'||t.id==='hf'||t.id==='ht'){S.hist={q:$('#hq').value,from:$('#hf').value,to:$('#ht').value};$('#hl').innerHTML=histList();ensureFrom(S.hist.from).then(ch=>{if(ch&&$('#hl'))$('#hl').innerHTML=histList()})}});
const onChange=async e=>{const t=e.target;
if(t.id==='rf'||t.id==='rt'){S.rep={from:$('#rf').value,to:$('#rt').value};await ensureFrom(S.rep.from);render()}
else if(t.id==='sname'){S.name=t.value.trim().slice(0,40)||'Hermes';await DB.put('meta',{k:'name',v:S.name});toast('Nome salvo.')}
else if(t.dataset.pf){const p=S.products.find(x=>x.id===t.dataset.id);
if(t.dataset.pf==='name'){const n=t.value.trim();if(!n){toast('O nome não pode ficar vazio.',1);return render()}p.name=n}
else{const c=toCents(t.value);if(!c){toast('Preço inválido.',1);return render()}p.price=c}
await DB.put('products',p);await loadProducts();render();toast('Produto atualizado.')}};
document.addEventListener('change',e=>Loader.run(()=>onChange(e)));

/* ========== Login e inicialização ========== */
function showLogin(){$('#login').hidden=false;$('#nav').hidden=true;$('#app').innerHTML=''}
$('#lf').addEventListener('submit',async e=>{e.preventDefault();const b=$('#lb'),m=$('#le');b.disabled=true;m.textContent='';
try{await signInWithEmailAndPassword(auth,$('#lem').value.trim(),$('#lpw').value)}
catch(err){m.textContent=err.code==='auth/network-request-failed'?'Sem conexão com a internet.':err.code==='auth/too-many-requests'?'Muitas tentativas. Aguarde alguns minutos.':'E-mail ou senha incorretos.';$('#lpw').value=''}
b.disabled=false});
const onAuth=async u=>{
if(!u)return showLogin();
$('#login').hidden=true;$('#nav').hidden=false;DB.setUser(u.uid);S.email=u.email;
try{
S.loadedFrom=isoDaysAgo(WIN);
const [sd,nm,pr,od]=await Promise.all([DB.get('meta','seeded'),DB.get('meta','name'),DB.all('products'),DB.orders(S.loadedFrom)]);
let prods=pr;
if(!sd){
for(const [i,[n,p]] of [['Churros tradicional',600],['Churros doce de leite',800],['Churros chocolate',800],['Churros goiabada',800]].entries())await DB.put('products',{id:uid(),name:n,price:p,pos:i});
await DB.put('meta',{k:'seeded',v:1});prods=await DB.all('products')}
if(nm)S.name=nm.v;
S.products=prods.sort((a,b)=>a.pos-b.pos);S.orders=od;render()}
catch(e){$('#app').innerHTML='<div class="card"><h1>Erro ao carregar</h1><p class="mu">Não foi possível acessar os dados. Verifique a internet e as regras do Firestore.</p></div>'}};
onAuthStateChanged(auth,u=>Loader.run(()=>onAuth(u)).finally(()=>Loader.ready()));
