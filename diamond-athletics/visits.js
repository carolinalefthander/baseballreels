// Counts visits to the demo and teaser: which page, how far, and which buttons. No names, and nothing anyone types.
// Open either page once with ?me=mark on a device to label that device's visits as Mark's.
(()=>{const API='https://script.google.com/macros/s/AKfycbwkmowhQvsHnJLPvvk_MX4_tPj5oowBasqgWM0CfDszmyCjJ1buLVQLHwO4l5N_jvou/exec';
if(!/^(www\.)?baseballreeliq\.com$/.test(location.hostname)||navigator.webdriver)return;
const get=(s,k)=>{try{return s().getItem(k)}catch{}},set=(s,k,v)=>{try{s().setItem(k,v)}catch{}},L=()=>localStorage,T=()=>sessionStorage;
const id=()=>[...crypto.getRandomValues(new Uint8Array(8))].map(b=>b.toString(16).padStart(2,'0')).join('');
const q=new URLSearchParams(location.search),me={mark:'Mark',test:'Test'}[(q.get('me')||'').toLowerCase()];
if(me){set(L,'da-who',me);q.delete('me');history.replaceState(null,'',location.pathname+(q+''&&'?'+q)+location.hash)}
let device=get(L,'da-device');if(!device)set(L,'da-device',device=id());
const u=navigator.userAgent,kind=/iPhone|iPod/.test(u)?'iPhone':/iPad/.test(u)||/Macintosh/.test(u)&&navigator.maxTouchPoints>1?'iPad':/Android/.test(u)?/Mobile/.test(u)?'Android phone':'Android tablet':'Computer';
let v;try{v=JSON.parse(get(T,'da-visit'))}catch{}
v=v||{id:id(),pages:[],seconds:0,step:-1,teaser:0};Object.assign(v,{device,kind,who:get(L,'da-who')||''});
const teaser=document.getElementById('v'),page=teaser?'Teaser':'Demo';if(!v.pages.includes(page))v.pages.push(page);
const STEPS=['welcome','stations','families','emails','check-in','test-day','growth','player-page','connections','finish'];
let sent='',timer;
const keep=()=>set(T,'da-visit',JSON.stringify(v));
const send=()=>{clearTimeout(timer);timer=0;keep();const b=JSON.stringify({visit:v});if(b==sent)return;sent=b;
 if(!(navigator.sendBeacon&&navigator.sendBeacon(API,b)))fetch(API,{method:'POST',mode:'no-cors',keepalive:true,body:b}).catch(()=>{})};
const soon=()=>{keep();timer=timer||setTimeout(send,1500)};
const step=()=>{const n=Math.max(0,STEPS.indexOf(location.hash.slice(1)));if(n>v.step){v.step=n;soon()}};
if(!teaser){step();addEventListener('hashchange',step)}
else teaser.addEventListener('timeupdate',()=>{const p=Math.ceil(100*teaser.currentTime/(teaser.duration||46)),was=v.teaser;if(p>was){v.teaser=Math.min(100,p);if(!was||p>=100||p>>2>was>>2&&p%25<4)soon()}});
document.addEventListener('click',e=>{live=Date.now();const b=e.target.closest?.('a,button');if(!b)return;const h=b.getAttribute('href')||'',k=b.id=='cmp'||b.id=='soc'?b.getAttribute('aria-checked')=='false'&&'choices':/\/coach\/$/.test(h)?'coach':/\/player\/#/.test(h)?'player':/^mailto:info@carolinalefthander/.test(h)?'tell':'';if(k&&!v[k]){v[k]=true;h?send():soon()}},true);
// Only time with the page in front and someone using it counts.
let live=Date.now(),n=0;for(const x of['scroll','input','keydown','touchstart'])addEventListener(x,()=>live=Date.now(),{passive:true,capture:true});
setInterval(()=>{if(document.hidden||Date.now()-live>120000&&!(teaser&&!teaser.paused))return;v.seconds+=5;keep();if(++n%12==0)send()},5000);
document.addEventListener('visibilitychange',()=>{if(document.hidden)send()});addEventListener('pagehide',send);
soon()})();
