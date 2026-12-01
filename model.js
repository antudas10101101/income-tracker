/* Income Target v2 — integer HUF, pure deterministic planning. */
(function(root){'use strict';
const dateAt=(d,n)=>{const t=new Date(d+'T12:00:00Z');t.setUTCDate(t.getUTCDate()+n);return t.toISOString().slice(0,10)};
const validDate=d=>{try{return typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&dateAt(d,0)===d}catch{return false}};
const daysBetween=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/86400000);
const sum=a=>a.reduce((x,y)=>x+y,0);const int=(x,min=0,max=1e12)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const newState=()=>({version:2,settings:{mode:'gross',weekend:1,strategy:'smart',rest:[],maxDaily:0},goals:[],records:[],legacy:[]});
const effective=g=>dateAt(g.deadline,-g.buffer);
const weight=(s,d)=>s.settings.rest.includes(d)?0:[0,6].includes(new Date(d+'T12:00:00Z').getUTCDay())?s.settings.weekend:1;
const available=(s,r)=>Math.max(0,r.gross-(s.settings.mode==='net'?r.expenses:0));
function funded(s,id,exclude='',until='9999-12-31'){return sum(s.records.filter(r=>r.date!==exclude&&r.date<=until).map(r=>r.alloc[id]||0))}
const remaining=(s,g,exclude='')=>Math.max(0,g.amount-funded(s,g.id,exclude));
const open=(s,g)=>g.status==='active'&&remaining(s,g)>0;
function nextDate(s,today){let starts=s.goals.filter(g=>open(s,g)).map(g=>g.start).sort();let last=s.records.at(-1)?.date;if(!last)return starts[0]||today;let n=dateAt(last,1);return starts.length&&starts[0]>n?starts[0]:n;}
function proportional(total,items){let w=sum(items.map(x=>x.weight)),p=0,old=0;return Object.fromEntries(items.map(x=>{p+=x.weight;let v=w?Math.floor(total*p/w):0;let a=v-old;old=v;return [x.id,a]}))}
function plan(s,first){
 const active=s.goals.filter(g=>open(s,g)).map(g=>({...g,left:remaining(s,g),end:effective(g)}));
 const last=active.map(g=>g.deadline).sort().at(-1)||first;
 const count=Math.max(1,daysBetween(first,last)+1);if(count>3660)throw Error('Planning horizon exceeds 10 years.');
 const dates=Array.from({length:count},(_,i)=>dateAt(first,i));const ws=dates.map(d=>weight(s,d));
 const impossible=active.filter(g=>!dates.some((d,i)=>ws[i]>0&&d>=g.start&&d<=g.end));
 const jobs=active.filter(g=>!impossible.includes(g)).sort((a,b)=>a.end.localeCompare(b.end)||a.deadline.localeCompare(b.deadline)||a.priority-b.priority||a.id.localeCompare(b.id));
 // Earliest-deadline-first is feasible for preemptible integer allocations with release dates.
 function simulate(base,collect=false){const left=jobs.map(g=>g.left),rows=[];
  for(let i=0;i<dates.length;i++){const d=dates[i];let cap=Math.ceil(base*ws[i]);let alloc={};for(let j=0;j<jobs.length;j++){let g=jobs[j];if(d>g.end&&left[j]>0&&!collect)return false;if(!cap||!left[j]||d<g.start||d>g.end)continue;let n=Math.min(cap,left[j]);left[j]-=n;cap-=n;if(collect)alloc[g.id]=n;}
   if(collect)rows.push({date:d,target:sum(Object.values(alloc)),alloc,weight:ws[i]});}
  return collect?rows:left.every(n=>n===0);
 }
 let lo=0,hi=Math.ceil(sum(jobs.map(g=>g.left))/Math.min(1,s.settings.weekend));while(lo<hi){let mid=Math.floor((lo+hi)/2);if(simulate(mid))hi=mid;else lo=mid+1;}
 return {base:lo,rows:simulate(lo,true),impossible:impossible.map(g=>g.id)};
}
function eligible(s,date,exclude='',manual=false){return s.goals.filter(g=>g.start<=date&&remaining(s,g,exclude)>0&&((g.status==='active'&&(manual||date<=g.deadline))||(exclude&&s.records.find(r=>r.date===exclude)?.alloc[g.id]>0)))}
function distribute(s,date,cash,quota={},strategy=s.settings.strategy,exclude=''){
 let gs=eligible(s,date,exclude).map(g=>({...g,left:remaining(s,g,exclude)}));let a={};let budget=Math.min(cash,sum(gs.map(g=>g.left)));
 const give=(g,n)=>{let v=Math.min(budget,g.left-(a[g.id]||0),Math.max(0,n));if(v>0){a[g.id]=(a[g.id]||0)+v;budget-=v;}};
 const byDeadline=(x,y)=>effective(x).localeCompare(effective(y))||x.deadline.localeCompare(y.deadline)||x.priority-y.priority||x.id.localeCompare(y.id);
 gs.sort(strategy==='priority'?(x,y)=>x.priority-y.priority||byDeadline(x,y):byDeadline);
 if(strategy==='balanced'){let p=proportional(budget,gs.map(g=>({id:g.id,weight:g.left})));gs.forEach(g=>give(g,p[g.id]));}
 if(strategy==='smart'){gs.forEach(g=>give(g,quota[g.id]||0));}
 gs.forEach(g=>give(g,budget));return a;
}
function checkAlloc(s,date,cash,alloc,exclude=''){if(!alloc||typeof alloc!=='object'||Array.isArray(alloc))throw Error('Invalid allocation.');let gs=eligible(s,date,exclude,true);for(const [id,n] of Object.entries(alloc)){if(!int(n)||n>0&&!gs.some(g=>g.id===id&&n<=remaining(s,g,exclude)))throw Error('Allocation exceeds an eligible goal’s remaining balance.');}if(sum(Object.values(alloc))>cash)throw Error('Allocations exceed available income.');return Object.fromEntries(Object.entries(alloc).filter(([id,n])=>n>0));}
function record(s,date,values,manual=null){let p=plan(s,date).rows[0];let alloc=manual===null?distribute(s,date,available(s,values),p.alloc):checkAlloc(s,date,available(s,values),manual);let r={date,...values,target:p.target,quota:p.alloc,alloc};s.records.push(r);return r;}
function edit(s,date,values,alloc){let i=s.records.findIndex(r=>r.date===date);if(i<0)throw Error('Record not found');let a=checkAlloc(s,date,available(s,values),alloc,date);s.records[i]={...s.records[i],...values,alloc:a};}
function status(s,g,today){let left=remaining(s,g),onTime=funded(s,g.id,'',g.deadline)>=g.amount;if(!left)return onTime?'Completed on time':'Completed late';if(g.status==='archived')return 'Archived';if(g.status==='paused')return 'Paused';if(today>g.deadline||s.records.at(-1)?.date>=g.deadline)return 'Deadline missed';if(today>effective(g))return 'Buffer missed';return today<g.start?'Upcoming':'In progress';}
function valid(s){try{if(!s||s.version!==2||!s.settings||!['gross','net'].includes(s.settings.mode)||!['smart','deadline','balanced','priority'].includes(s.settings.strategy)||!Number.isFinite(s.settings.weekend)||s.settings.weekend<.25||s.settings.weekend>4||!int(s.settings.maxDaily)||!Array.isArray(s.settings.rest)||!s.settings.rest.every(validDate)||!Array.isArray(s.goals)||s.goals.length>200||!Array.isArray(s.records)||!Array.isArray(s.legacy)||s.legacy.some(p=>!p||typeof p!=='object'||typeof p.name!=='string'))return false;
 let ids=new Set();for(let g of s.goals){if(!g||typeof g.id!=='string'||!/^g[\w-]{1,80}$/.test(g.id)||ids.has(g.id)||typeof g.name!=='string'||!g.name.trim()||g.name.length>80||!int(g.amount,1,1e9)||!validDate(g.start)||!validDate(g.deadline)||daysBetween(g.start,g.deadline)<0||daysBetween(g.start,g.deadline)>730||!int(g.buffer,0,daysBetween(g.start,g.deadline))||!int(g.priority,1,10)||!['active','paused','archived'].includes(g.status))return false;ids.add(g.id)}
 let prev='';for(let r of s.records){if(!r||!validDate(r.date)||r.date<=prev||!int(r.gross,0,1e9)||!int(r.expenses,0,1e9)||!Number.isFinite(r.hours)||r.hours<0||r.hours>24||typeof r.note!=='string'||r.note.length>200||!int(r.target)||!r.alloc||!r.quota||[r.alloc,r.quota].some(o=>typeof o!=='object'||Array.isArray(o)||Object.entries(o).some(([id,n])=>!ids.has(id)||!int(n)))||sum(Object.values(r.alloc))>available(s,r)||sum(Object.values(r.quota))>r.target)return false;prev=r.date}
 return s.goals.every(g=>funded(s,g.id)<=g.amount);
 }catch{return false}}
function migrate(old){if(!old||old.version!==1||!Array.isArray(old.history))throw Error('Unknown backup format');let s=newState();s.legacy=old.history;let p=old.current;if(!p)return s;let g={id:'g-migrated',name:p.name,amount:p.goal,start:p.start,deadline:dateAt(p.start,p.days-1),buffer:p.buffer,priority:1,status:'active'};s.goals.push(g);s.settings.mode=p.mode;s.settings.weekend=p.weekend;s.settings.rest=p.rest.filter(i=>i<p.days-p.buffer).map(i=>dateAt(p.start,i));let left=g.amount;for(let [i,r] of p.records.entries()){let n=Math.min(left,available(s,r));left-=n;s.records.push({date:dateAt(p.start,i),gross:r.gross,expenses:r.expenses,hours:r.hours,note:r.note,target:r.target,quota:{[g.id]:r.target},alloc:n?{[g.id]:n}:{}})}return s;}
const api={dateAt,validDate,daysBetween,sum,newState,effective,weight,available,funded,remaining,open,nextDate,plan,eligible,distribute,checkAlloc,record,edit,status,valid,migrate};if(typeof module!=='undefined')module.exports=api;else root.Model=api;
})(typeof window!=='undefined'?window:globalThis);
