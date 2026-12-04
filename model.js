/* Income Target v2 — integer HUF, pure deterministic planning. */
(function(root){'use strict';
const dateAt=(d,n)=>{const t=new Date(d+'T12:00:00Z');t.setUTCDate(t.getUTCDate()+n);return t.toISOString().slice(0,10)};
const validDate=d=>{try{return typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&dateAt(d,0)===d}catch{return false}};
const daysBetween=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/86400000);
const sum=a=>a.reduce((x,y)=>x+y,0);const int=(x,min=0,max=1e12)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const newState=()=>({version:2,settings:{mode:'gross',weekend:1,strategy:'smart',smoothing:0,rest:[],maxDaily:0},goals:[],records:[],legacy:[],deletedDates:[]});
const effective=g=>dateAt(g.deadline,-g.buffer);
const weight=(s,d)=>s.settings.rest.includes(d)?0:[0,6].includes(new Date(d+'T12:00:00Z').getUTCDay())?s.settings.weekend:1;
const available=(s,r)=>Math.max(0,r.gross-(s.settings.mode==='net'?r.expenses:0));
function funded(s,id,exclude='',until='9999-12-31'){return sum(s.records.filter(r=>r.date!==exclude&&r.date<=until).map(r=>r.alloc[id]||0))}
const remaining=(s,g,exclude='')=>Math.max(0,g.amount-funded(s,g.id,exclude));
const open=(s,g)=>g.status==='active'&&remaining(s,g)>0;
function nextDate(s,today){let starts=s.goals.filter(g=>open(s,g)).map(g=>g.start).sort();let last=s.records.at(-1)?.date;let pending=[...(s.deletedDates||[])].sort()[0];let n=last?dateAt(last,1):starts[0]||today;if(last&&starts.length&&starts[0]>n)n=starts[0];if(pending&&(!starts.length||pending<n))return pending;return n;}
// The live plan starts today (or the next unrecorded date), never in the past.
function liveDate(s,today){
 const recorded=new Set(s.records.map(r=>r.date));
 let d=today;
 while(recorded.has(d))d=dateAt(d,1);
 return d;
}
function proportional(total,items){let w=sum(items.map(x=>x.weight)),p=0,old=0;return Object.fromEntries(items.map(x=>{p+=x.weight;let v=w?Math.floor(total*p/w):0;let a=v-old;old=v;return [x.id,a]}))}
// Minimum-peak, weighted EDF schedule. Select the most constrained interval,
// schedule its jobs at constant weighted pace, then remove it and repeat.
// This also levels the remaining tail rather than finishing all goals early.
function balancedRows(rows,jobs){
 const out=rows.map(r=>({...r,target:0,alloc:{}}));
 let free=rows.map((r,i)=>i).filter(i=>rows[i].weight>0), pending=[...jobs];
 const lower=(date,upper=false)=>{let l=0,h=free.length;while(l<h){let m=(l+h)>>1;if(rows[free[m]].date<date||(upper&&rows[free[m]].date===date))l=m+1;else h=m;}return l;};
 const order=(a,b)=>a.end.localeCompare(b.end)||a.priority-b.priority||a.id.localeCompare(b.id);
 while(pending.length){
  const spans=pending.map(g=>({g,a:lower(g.start),b:lower(g.end,true)-1}));
  if(spans.some(x=>x.a>x.b))throw Error('No eligible workday in balanced plan.');
  const starts=[...new Set(spans.map(x=>x.a))].sort((a,b)=>a-b), ends=[...new Set(spans.map(x=>x.b))].sort((a,b)=>a-b);
  const prefix=[0];for(const i of free)prefix.push(prefix.at(-1)+rows[i].weight);
  let best=-1,L=0,R=0,total=0;
  for(const l of starts){
   const at=new Map();for(const x of spans)if(x.a>=l)at.set(x.b,(at.get(x.b)||0)+x.g.left);
   let demand=0;for(const r of ends){demand+=at.get(r)||0;if(r<l||!demand)continue;const density=demand/(prefix[r+1]-prefix[l]);if(density>best){best=density;L=l;R=r;total=demand;}}
  }
  const group=spans.filter(x=>x.a>=L&&x.b<=R).map(x=>x.g).sort(order);
  if(!group.length)throw Error('Unable to balance plan.');
  const left=group.map(g=>g.left), amount=total;let used=0;
  for(let k=L;k<=R;k++){
   const i=free[k],d=rows[i].date;let cap=k===R?Math.max(0,amount-used):best*rows[i].weight;
   for(let j=0;j<group.length;j++){const g=group[j];if(d<g.start||d>g.end||left[j]<=0||cap<=0)continue;const n=Math.min(left[j],cap);out[i].alloc[g.id]=n;left[j]-=n;cap-=n;used+=n;}
  }
  // Floating-point residuals only; assign them within the job's own window.
  for(let j=0;j<group.length;j++){if(left[j]>0.0001)throw Error('Balanced plan did not meet a deadline.');if(left[j]>0){let k=R;while(k>=L&&rows[free[k]].date>group[j].end)k--;const r=out[free[k]];r.alloc[group[j].id]=(r.alloc[group[j].id]||0)+left[j];}}
  const ids=new Set(group.map(g=>g.id));pending=pending.filter(g=>!ids.has(g.id));free.splice(L,R-L+1);
 }
 return out;
}
// Blend complete feasible schedules per goal; cumulative integer rounding
// keeps every amount exact and preserves all start dates and deadlines.
function blendRows(early,balanced,jobs,smoothing){
 const q=smoothing/100, out=early.map(r=>({...r,target:0,alloc:{}}));
 for(const g of jobs){
  let cumulative=0,allocated=0,last=-1;
  for(let i=0;i<early.length;i++)if((early[i].alloc[g.id]||0)>0||(balanced[i].alloc[g.id]||0)>0)last=i;
  for(let i=0;i<=last;i++){
   const a=early[i].alloc[g.id]||0,b=balanced[i].alloc[g.id]||0,n=(1-q)*a+q*b;
   if(!n&&i!==last)continue;
   cumulative+=n;
   const next=i===last?g.left:Math.min(g.left,Math.max(allocated,Math.ceil(cumulative-0.0001)));
   const delta=next-allocated;if(delta>0){out[i].alloc[g.id]=delta;out[i].target+=delta;}allocated=next;
  }
 }
 return out;
}
function lastPlanDate(s,first,active){
 return [first,...active.map(g=>g.deadline),...(s.deletedDates||[])].sort().at(-1);
}
function planResult(start,rows,impossible){
 const base=rows.reduce((peak,r)=>r.weight?Math.max(peak,Math.ceil(r.target/r.weight)):peak,0);
 return {start,base,rows,impossible};
}
function buildPlan(s,first,smoothing){
 const active=s.goals.filter(g=>open(s,g)).map(g=>({...g,left:remaining(s,g),end:effective(g)}));
 const last=lastPlanDate(s,first,active);
 const count=Math.max(1,daysBetween(first,last)+1);if(count>3660)throw Error('Planning horizon exceeds 10 years.');
 const recorded=new Set(s.records.map(r=>r.date));const dates=Array.from({length:count},(_,i)=>dateAt(first,i)).filter(d=>!recorded.has(d));const ws=dates.map(d=>weight(s,d));
 const impossible=active.filter(g=>!dates.some((d,i)=>ws[i]>0&&d>=g.start&&d<=g.end));
 const jobs=active.filter(g=>!impossible.includes(g));
 // Each goal saves independently across its remaining eligible weighted workdays.
 let rows=dates.map((date,i)=>({date,target:0,alloc:{},weight:ws[i]}));
 for(const g of jobs){
  const eligibleDays=dates.map((d,i)=>i).filter(i=>ws[i]>0&&dates[i]>=g.start&&dates[i]<=g.end);
  let left=g.left,weightLeft=sum(eligibleDays.map(i=>ws[i]));
  for(const i of eligibleDays){
   const n=Math.min(left,Math.ceil(left*ws[i]/weightLeft));
   if(n>0){rows[i].alloc[g.id]=n;rows[i].target+=n;}
   left-=n;weightLeft-=ws[i];
  }
 }
 if(smoothing>0&&jobs.length)rows=blendRows(rows,balancedRows(rows,jobs),jobs,smoothing);
 return planResult(first,rows,impossible.map(g=>g.id));
}
function planningInputs(s){
 const {smoothing,weekend,rest,strategy,mode}=s.settings;
 const goals=s.goals.map(g=>[g.id,g.amount,g.start,g.deadline,g.buffer,g.priority,g.status]);
 return JSON.stringify([smoothing,weekend,rest,strategy,mode,goals]);
}
function sameShares(a,b){
 const ids=new Set([...Object.keys(a),...Object.keys(b)]);
 for(const id of ids)if((a[id]||0)!==(b[id]||0))return false;
 return true;
}
function plan(s,first,smoothing=s.settings.smoothing??0){
 const saved=s.smoothingPlan;
 if(smoothing>0 && smoothing===s.settings.smoothing && saved && saved.start<first &&
    saved.inputs===planningInputs(s)){
  // Recreate the opening balances by leaving out only the entries being replayed.
  const entries=new Map(s.records.filter(r=>r.date>=saved.start&&r.date<first).map(r=>[r.date,r]));
  const opening={...s,records:s.records.filter(r=>!entries.has(r.date))};
  const openingEnd=lastPlanDate(opening,first,opening.goals.filter(g=>open(opening,g)));
  if(entries.has(saved.start)&&daysBetween(saved.start,openingEnd)<3660){
   const original=buildPlan(opening,saved.start,smoothing);
   const followed=original.rows.every(row=>{
    if(row.date>=first)return true;
    const r=entries.get(row.date);
    if(!r)return row.target===0;
    return r.target===row.target&&sameShares(r.quota,row.alloc)&&sameShares(r.alloc,row.alloc);
   });
   if(followed){
    const end=lastPlanDate(s,first,s.goals.filter(g=>open(s,g)));
    const rows=original.rows.filter(r=>r.date>=first&&r.date<=end);
    if(rows.length)return planResult(saved.start,rows,original.impossible);
   }
  }
 }
 return buildPlan(s,first,smoothing);
}
// Only unrecorded eligible working days count towards an unfinished goal.
function goalDays(s,g,p){
 if(!open(s,g))return 0;
 const end=effective(g);
 return p.rows.filter(r=>r.weight>0&&r.date>=g.start&&r.date<=end).length;
}
function targetSummary(s,p,today){
 const active=s.goals.filter(g=>open(s,g));
 const row=p.rows[0];
 const workdays=p.rows.filter(r=>r.weight>0&&active.some(g=>r.date>=g.start&&r.date<=effective(g))).length;
 const calendarDays=active.length?p.rows.filter(r=>active.some(g=>r.date>=g.start&&r.date<=g.deadline)).length:0;
 const saved=s.records.find(r=>r.date===today);
 return {date:row?.date||null,target:row?.target||0,workdays,calendarDays,savedToday:saved?{target:saved.target,actual:available(s,saved)}:null};
}
function planStats(p){
 const earning=p.rows.filter(r=>r.target>0),first=earning[0]||null,last=earning.at(-1)||null;
 return {first,last,peak:earning.reduce((m,r)=>Math.max(m,r.target),0),min:earning.length?earning.reduce((m,r)=>Math.min(m,r.target),Infinity):0,total:sum(earning.map(r=>r.target))};
}
function eligible(s,date,exclude='',manual=false){return s.goals.filter(g=>g.start<=date&&remaining(s,g,exclude)>0&&((g.status==='active'&&(manual||date<=g.deadline))||(exclude&&s.records.find(r=>r.date===exclude)?.alloc[g.id]>0)))}
function distribute(s,date,cash,quota={},strategy=s.settings.strategy,exclude=''){
 let gs=eligible(s,date,exclude).map(g=>({...g,left:remaining(s,g,exclude)}));let a={};let budget=Math.min(cash,sum(gs.map(g=>g.left)));
 const give=(g,n)=>{let v=Math.min(budget,g.left-(a[g.id]||0),Math.max(0,n));if(v>0){a[g.id]=(a[g.id]||0)+v;budget-=v;}};
 const byDeadline=(x,y)=>effective(x).localeCompare(effective(y))||x.deadline.localeCompare(y.deadline)||x.priority-y.priority||x.id.localeCompare(y.id);
 gs.sort(strategy==='priority'?(x,y)=>x.priority-y.priority||byDeadline(x,y):byDeadline);
 const smoothed=(s.settings.smoothing??0)>0;
 if(smoothed){
  // Meet the planned quotas first, with earlier deadlines first on a shortfall.
  [...gs].sort(byDeadline).forEach(g=>give(g,quota[g.id]||0));
 }
 if(strategy==='balanced'){let p=proportional(budget,gs.map(g=>({id:g.id,weight:g.left-(a[g.id]||0)})));gs.forEach(g=>give(g,p[g.id]));}
 if(strategy==='smart'&&!smoothed){
  const quotas=gs.map(g=>({id:g.id,weight:Math.min(g.left,Math.max(0,quota[g.id]||0))}));
  const needed=sum(quotas.map(q=>q.weight));
  if(needed>budget){const p=proportional(budget,quotas);gs.forEach(g=>give(g,p[g.id]));}
  else gs.forEach(g=>give(g,quotas.find(q=>q.id===g.id).weight));
 }
 gs.forEach(g=>give(g,budget));return a;
}
function checkAlloc(s,date,cash,alloc,exclude=''){if(!alloc||typeof alloc!=='object'||Array.isArray(alloc))throw Error('Invalid allocation.');let gs=eligible(s,date,exclude,true);for(const [id,n] of Object.entries(alloc)){if(!int(n)||n>0&&!gs.some(g=>g.id===id&&n<=remaining(s,g,exclude)))throw Error('Allocation exceeds an eligible goal’s remaining balance.');}if(sum(Object.values(alloc))>cash)throw Error('Allocations exceed available income.');return Object.fromEntries(Object.entries(alloc).filter(([id,n])=>n>0));}
function record(s,date,values,manual=null,today=date){
 if(s.records.some(r=>r.date===date))throw Error('This day is already recorded.');
 const schedule=plan(s,date),row=schedule.rows[0];
 if(!row||row.date!==date)throw Error('This day is not pending.');
 const cash=available(s,values);
 const alloc=manual===null?distribute(s,date,cash,row.alloc):checkAlloc(s,date,cash,manual);
 const r={date,...values,target:row.target,quota:row.alloc,alloc};
 const backfill=date<today||s.records.at(-1)?.date>date;
 if(s.settings.smoothing>0&&!backfill&&sameShares(alloc,row.alloc)){
  s.smoothingPlan={start:schedule.start,inputs:planningInputs(s)};
 }else{
  delete s.smoothingPlan;
 }
 s.records.push(r);
 s.records.sort((a,b)=>a.date.localeCompare(b.date));
 s.deletedDates=(s.deletedDates||[]).filter(d=>d!==date);
 return r;
}
function edit(s,date,values,alloc){let i=s.records.findIndex(r=>r.date===date);if(i<0)throw Error('Record not found');let a=checkAlloc(s,date,available(s,values),alloc,date);if(!sameShares(s.records[i].alloc,a))delete s.smoothingPlan;s.records[i]={...s.records[i],...values,alloc:a};}
function deleteGoal(s,id){if(!s.goals.some(g=>g.id===id))throw Error('Goal not found.');delete s.smoothingPlan;s.goals=s.goals.filter(g=>g.id!==id);for(const r of s.records){delete r.alloc[id];delete r.quota[id];}}
function deleteRecord(s,date){if(!s.records.some(r=>r.date===date))throw Error('Record not found.');delete s.smoothingPlan;s.records=s.records.filter(r=>r.date!==date);s.deletedDates=[...new Set([...(s.deletedDates||[]),date])].sort();}
function status(s,g,today){let left=remaining(s,g),onTime=funded(s,g.id,'',g.deadline)>=g.amount;if(!left)return onTime?'Completed on time':'Completed late';if(g.status==='archived')return 'Archived';if(g.status==='paused')return 'Paused';if(today>g.deadline||s.records.at(-1)?.date>=g.deadline)return 'Deadline missed';if(today>effective(g))return 'Buffer missed';return today<g.start?'Upcoming':'In progress';}
function valid(s){try{if(!s||s.version!==2||!s.settings||!['gross','net'].includes(s.settings.mode)||!['smart','deadline','balanced','priority'].includes(s.settings.strategy)||!Number.isFinite(s.settings.weekend)||s.settings.weekend<.25||s.settings.weekend>4||!int(s.settings.maxDaily)||(s.settings.smoothing!==undefined&&!int(s.settings.smoothing,0,100))||!Array.isArray(s.settings.rest)||!s.settings.rest.every(validDate)||!Array.isArray(s.goals)||s.goals.length>200||!Array.isArray(s.records)||!Array.isArray(s.legacy)||s.legacy.some(p=>!p||typeof p!=='object'||typeof p.name!=='string'))return false;
 let ids=new Set();for(let g of s.goals){if(!g||typeof g.id!=='string'||!/^g[\w-]{1,80}$/.test(g.id)||ids.has(g.id)||typeof g.name!=='string'||!g.name.trim()||g.name.length>80||!int(g.amount,1,1e9)||!validDate(g.start)||!validDate(g.deadline)||daysBetween(g.start,g.deadline)<0||daysBetween(g.start,g.deadline)>730||!int(g.buffer,0,daysBetween(g.start,g.deadline))||!int(g.priority,1,10)||!['active','paused','archived'].includes(g.status))return false;ids.add(g.id)}
 if(s.deletedDates!==undefined&&(!Array.isArray(s.deletedDates)||!s.deletedDates.every(validDate)||new Set(s.deletedDates).size!==s.deletedDates.length||s.deletedDates.some(d=>s.records.some(r=>r.date===d))))return false;
 if(s.smoothingPlan!==undefined&&(!validDate(s.smoothingPlan.start)||typeof s.smoothingPlan.inputs!=='string'||!s.records.some(r=>r.date===s.smoothingPlan.start)))return false;
 let prev='';for(let r of s.records){if(!r||!validDate(r.date)||r.date<=prev||!int(r.gross,0,1e9)||!int(r.expenses,0,1e9)||!Number.isFinite(r.hours)||r.hours<0||r.hours>24||typeof r.note!=='string'||r.note.length>200||!int(r.target)||!r.alloc||!r.quota||[r.alloc,r.quota].some(o=>typeof o!=='object'||Array.isArray(o)||Object.entries(o).some(([id,n])=>!ids.has(id)||!int(n)))||sum(Object.values(r.alloc))>available(s,r)||sum(Object.values(r.quota))>r.target)return false;prev=r.date}
 return s.goals.every(g=>funded(s,g.id)<=g.amount);
 }catch{return false}}
function migrate(old){if(!old||old.version!==1||!Array.isArray(old.history))throw Error('Unknown backup format');let s=newState();s.legacy=old.history;let p=old.current;if(!p)return s;let g={id:'g-migrated',name:p.name,amount:p.goal,start:p.start,deadline:dateAt(p.start,p.days-1),buffer:p.buffer,priority:1,status:'active'};s.goals.push(g);s.settings.mode=p.mode;s.settings.weekend=p.weekend;s.settings.rest=p.rest.filter(i=>i<p.days-p.buffer).map(i=>dateAt(p.start,i));let left=g.amount;for(let [i,r] of p.records.entries()){let n=Math.min(left,available(s,r));left-=n;s.records.push({date:dateAt(p.start,i),gross:r.gross,expenses:r.expenses,hours:r.hours,note:r.note,target:r.target,quota:{[g.id]:r.target},alloc:n?{[g.id]:n}:{}})}return s;}
const api={dateAt,validDate,daysBetween,sum,newState,effective,weight,available,funded,remaining,open,nextDate,liveDate,planningInputs,plan,goalDays,targetSummary,planStats,eligible,distribute,checkAlloc,record,edit,deleteGoal,deleteRecord,status,valid,migrate};if(typeof module!=='undefined')module.exports=api;else root.Model=api;
})(typeof window!=='undefined'?window:globalThis);
