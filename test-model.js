const assert=require('node:assert/strict'),M=require('./model');let count=0;
function test(name,fn){fn();count++;console.log('PASS',name)}
const start='2026-12-01',end=n=>M.dateAt(start,n-1),make=(id,amount,days,extra={})=>({id:'g'+id,name:id,amount,start,deadline:end(days),priority:5,buffer:0,status:'active',...extra});
const state=(...gs)=>({...M.newState(),goals:gs});const v=(gross,expenses=0)=>({gross,expenses,hours:0,note:''});
const total=(p,id)=>M.sum(p.rows.map(r=>r.alloc[id]||0));
test('single goal redistributes with frozen completed target',()=>{let s=state(make('a',300000,30));assert.equal(M.plan(s,start).base,10000);M.record(s,start,v(8000));let p=M.plan(s,end(2));assert.equal(s.records[0].target,10000);assert.equal(total(p,'ga'),292000);assert.equal(p.base,10069);});
test('multiple deadlines add independent daily targets and meet all deadlines',()=>{let s=state(make('a',240000,30),make('b',80000,40),make('c',100000,50));let p=M.plan(s,start);assert.equal(p.base,12000);for(let g of s.goals){assert.equal(total(p,g.id),g.amount);assert(p.rows.every(r=>r.date<=g.deadline||!r.alloc[g.id]));}for(let row of p.rows)M.record(s,row.date,v(row.target));assert(s.goals.every(g=>M.remaining(s,g)===0));assert(M.valid(s));});
test('future start dates respected',()=>{let s=state(make('a',10000,10),make('b',40000,10,{start:end(9)}));let p=M.plan(s,start);assert.equal(p.base,21000);assert(p.rows.every(r=>r.date>=end(9)||!r.alloc.gb));assert.equal(total(p,'gb'),40000);});
test('weighted weekends and rest days, buffer',()=>{let s=state(make('a',90000,10,{buffer:2}));s.settings.weekend=2;s.settings.rest=[end(1),end(3)];let p=M.plan(s,start);assert.equal(total(p,'ga'),90000);assert(p.rows.every(r=>!s.settings.rest.includes(r.date)||r.target===0));assert(p.rows.every(r=>r.date<=end(8)||r.target===0));});
test('no work days marked impossible without blocking other goals',()=>{let s=state(make('a',100,1),make('b',100,3));s.settings.rest=[start];let p=M.plan(s,start);assert.deepEqual(p.impossible,['ga']);assert.equal(total(p,'gb'),100);});
test('surplus allocated once, excess unallocated',()=>{let s=state(make('a',100,2),make('b',200,3));let r=M.record(s,start,v(500));assert.equal(M.sum(Object.values(r.alloc)),300);assert.equal(M.available(s,r)-300,200);assert(M.valid(s));});
test('all four allocation methods conserve cash',()=>{for(let strategy of ['smart','deadline','balanced','priority']){let s=state(make('a',100,2,{priority:9}),make('b',300,3,{priority:1}));s.settings.strategy=strategy;let r=M.record(s,start,v(80));assert.equal(M.sum(Object.values(r.alloc)),80);if(strategy==='priority')assert.equal(r.alloc.gb,80);if(strategy==='deadline')assert.equal(r.alloc.ga,80);if(strategy==='balanced'){assert.equal(r.alloc.ga,20);assert.equal(r.alloc.gb,60);}assert(M.valid(s));}});
test('manual allocation rejects double counting and overfunding',()=>{let s=state(make('a',100,2),make('b',300,3));assert.throws(()=>M.record(s,start,v(80),{ga:80,gb:80}));assert.throws(()=>M.record(s,start,v(500),{ga:101}));M.record(s,start,v(80),{gb:60});assert.equal(M.remaining(s,s.goals[1]),240);});
test('edit preserves every recorded target and other allocations',()=>{let s=state(make('a',1000,3),make('b',2000,4));M.record(s,start,v(400));M.record(s,end(2),v(100));let snapshot=JSON.stringify(s.records[1]),target=s.records[0].target;M.edit(s,start,v(200),{ga:200});assert.equal(s.records[0].target,target);assert.equal(JSON.stringify(s.records[1]),snapshot);assert(M.valid(s));});
test('late funding manual only, late completion distinguished',()=>{let s=state(make('a',100,1));M.record(s,start,v(0));let date=end(2);assert.equal(M.plan(s,date).rows[0].target,0);assert.deepEqual(M.distribute(s,date,100),{});M.record(s,date,v(100),{ga:100});assert.equal(M.status(s,s.goals[0],date),'Completed late');});
test('net basis, negative available floors at zero',()=>{let s=state(make('a',100,2));s.settings.mode='net';M.record(s,start,v(20,30));assert.equal(M.funded(s,'ga'),0);M.record(s,end(2),v(120,20));assert.equal(M.funded(s,'ga'),100);});
test('paused and archived goals excluded',()=>{let s=state(make('a',100,2,{status:'paused'}),make('b',100,2,{status:'archived'}),make('c',100,2));let p=M.plan(s,start);assert.equal(total(p,'ga'),0);assert.equal(total(p,'gb'),0);assert.equal(total(p,'gc'),100);});
test('v1 migration retains targets and records',()=>{let old={version:1,history:[],current:{name:'Old',goal:1000,start,days:10,buffer:0,weekend:1,mode:'gross',rest:[],records:[{gross:90,expenses:0,hours:1,note:'',target:100}]}};let s=M.migrate(old);assert(M.valid(s));assert.equal(s.records[0].target,100);assert.equal(M.funded(s,'g-migrated'),90);});
test('invalid backup cannot allocate same cash twice',()=>{let s=state(make('a',100,2),make('b',100,2));M.record(s,start,v(100));s.records[0].alloc={ga:100,gb:100};assert(!M.valid(s));});
test('user example: simultaneous saving 210 in 3 days and 1000 in 5 days',()=>{let s=state(make('a',210,3),make('b',1000,5));let p=M.plan(s,start);assert.deepEqual(p.rows.map(r=>r.target),[270,270,270,200,200]);for(let row of p.rows){let r=M.record(s,row.date,v(row.target));assert.deepEqual(r.alloc,row.alloc);}assert(s.goals.every(g=>M.remaining(s,g)===0));});
test('shortfall shared proportionally to daily quotas',()=>{let s=state(make('a',210,3),make('b',1000,5));let r=M.record(s,start,v(135));assert.deepEqual(r.alloc,{ga:35,gb:100});assert.equal(r.target,270);assert.equal(M.plan(s,end(2)).rows[0].target,313);});
test('surplus reduces future targets and preserves saved target',()=>{let s=state(make('a',210,3),make('b',1000,5));let r=M.record(s,start,v(300));assert.deepEqual(r.alloc,{ga:100,gb:200});assert.equal(r.target,270);assert.equal(M.plan(s,end(2)).rows[0].target,255);});
test('integer rounding never overfunds and meets deadline',()=>{let s=state(make('a',100,3),make('b',1,5));let p=M.plan(s,start);assert.deepEqual(p.rows.map(r=>r.target),[35,33,33,0,0]);assert.equal(total(p,'ga'),100);assert.equal(total(p,'gb'),1);});
test('delete a funded goal retains income and targets and releases its allocation',()=>{let s=state(make('a',210,3),make('b',1000,5));M.record(s,start,v(270));M.deleteGoal(s,'ga');assert.equal(s.goals.length,1);assert.equal(s.records[0].gross,270);assert.equal(s.records[0].target,270);assert.deepEqual(s.records[0].alloc,{gb:200});assert.deepEqual(s.records[0].quota,{gb:200});assert.equal(M.plan(s,end(2)).rows[0].target,200);assert(M.valid(s));});
test('delete latest record reverses allocations and reopens day',()=>{let s=state(make('a',210,3));M.record(s,start,v(70));M.record(s,end(2),v(70));M.deleteRecord(s,end(2));assert.equal(M.funded(s,'ga'),70);assert.equal(M.nextDate(s,end(3)),end(2));assert.equal(s.records[0].target,70);M.record(s,end(2),v(50));assert.equal(M.plan(s,end(3)).rows[0].target,90);assert(M.valid(s));});
test('delete older record reopens day without changing later saved records',()=>{let s=state(make('a',210,3),make('b',1000,5));M.record(s,start,v(270));M.record(s,end(2),v(270));let snapshot=JSON.stringify(s.records[1]);M.deleteRecord(s,start);assert.equal(M.nextDate(s,end(3)),start);let p=M.plan(s,start);assert(!p.rows.some(r=>r.date===end(2)));assert.equal(total(p,'ga'),140);assert.equal(total(p,'gb'),800);M.record(s,start,v(270));assert.equal(JSON.stringify(s.records[1]),snapshot);assert.equal(M.nextDate(s,end(3)),end(3));assert(M.valid(s));});
test('deleted day can be re-recorded even when no goals remain',()=>{let s=state(make('a',100,1));M.record(s,start,v(100));M.deleteGoal(s,'ga');M.deleteRecord(s,start);assert.equal(M.nextDate(s,end(3)),start);M.record(s,start,v(20));assert.equal(s.records[0].gross,20);assert(M.valid(s));});
test('old backups remain compatible and duplicate days rejected',()=>{let s=state(make('a',100,2));delete s.deletedDates;assert(M.valid(s));M.record(s,start,v(50));assert.throws(()=>M.record(s,start,v(50)));assert(M.valid(s));});
test('zero income completes a workday and raises all pending targets',()=>{let s=state(make('a',30000,5));let r=M.record(s,start,v(0));let p=M.plan(s,M.nextDate(s,start));assert.equal(r.target,6000);assert.equal(r.gross,0);assert.equal(M.remaining(s,s.goals[0]),30000);assert.deepEqual(p.rows.map(r=>r.target),[7500,7500,7500,7500]);assert.equal(M.goalDays(s,s.goals[0],p),4);assert.deepEqual(M.targetSummary(s,p,start),{date:end(2),target:7500,workdays:4,calendarDays:4,savedToday:{target:6000,actual:0}});assert(M.valid(s));});
test('multiple goals and two consecutive zero-income records',()=>{let s=state(make('a',210,3),make('b',1000,5));M.record(s,start,v(0),{});let p=M.plan(s,M.nextDate(s,start));assert.equal(M.targetSummary(s,p,start).target,355);M.record(s,end(2),v(0),{});p=M.plan(s,M.nextDate(s,end(2)));assert.equal(M.targetSummary(s,p,end(2)).target,544);assert.deepEqual(s.records.map(r=>r.target),[270,355]);assert.equal(M.goalDays(s,s.goals[0],p),1);assert.equal(M.goalDays(s,s.goals[1],p),3);assert(M.valid(s));});
test('editing actual to zero recomputes pending target without altering saved targets',()=>{let s=state(make('a',30000,5));M.record(s,start,v(6000));M.edit(s,start,v(0),{});let p=M.plan(s,M.nextDate(s,start));assert.equal(M.targetSummary(s,p,start).target,7500);assert.equal(s.records[0].target,6000);assert(M.valid(s));});
test('rest day zero does not raise weighted workday requirements',()=>{let s=state(make('a',30000,5));s.settings.rest=[start];M.record(s,start,v(0));let p=M.plan(s,M.nextDate(s,start));assert.equal(M.targetSummary(s,p,start).target,7500);assert.equal(M.goalDays(s,s.goals[0],p),4);assert.equal(s.records[0].target,0);});
test('target summary distinguishes completed goal and deleted days',()=>{let s=state(make('a',100,2));M.record(s,start,v(100));let p=M.plan(s,M.nextDate(s,start));assert.equal(M.targetSummary(s,p,start).target,0);assert.equal(M.goalDays(s,s.goals[0],p),0);M.deleteRecord(s,start);p=M.plan(s,M.nextDate(s,start));assert.equal(M.targetSummary(s,p,start).target,50);assert.equal(M.goalDays(s,s.goals[0],p),2);assert(M.valid(s));});
test('new goal starting today increases live target despite missing earlier dates',()=>{let s=state(make('a',1000,10));let now=end(4);assert.equal(M.plan(s,M.liveDate(s,now)).rows[0].target,143);s.goals.push(make('b',900,6,{start:now,deadline:M.dateAt(now,2)}));let p=M.plan(s,M.liveDate(s,now));assert.equal(p.rows[0].target,443);assert.deepEqual(p.rows[0].alloc,{ga:143,gb:300});});
test('222 example new goal immediately adds its share',()=>{let s=state(make('a',1998,10));let now=end(2);assert.equal(M.plan(s,M.liveDate(s,now)).rows[0].target,222);s.goals.push(make('b',30000,6,{start:now,deadline:M.dateAt(now,29)}));assert.equal(M.plan(s,M.liveDate(s,now)).rows[0].target,1222);});
test('recorded zero today advances live date and recalculates every goal',()=>{let s=state(make('a',210,3),make('b',1000,5));M.record(s,start,v(0));let d=M.liveDate(s,start);assert.equal(d,end(2));assert.equal(M.plan(s,d).rows[0].target,355);s.goals.push(make('c',400,5,{start:d,deadline:M.dateAt(d,1)}));assert.equal(M.plan(s,d).rows[0].target,555);assert.equal(s.records[0].target,270);});
test('missing past days do not count, but backfilled earnings reduce live balance',()=>{let s=state(make('a',1000,10));let now=end(4);M.record(s,now,v(100));let d=M.liveDate(s,now);assert.equal(d,end(5));assert.equal(M.plan(s,d).rows[0].target,150);let snap=JSON.stringify(s.records[0]);M.record(s,start,v(300));assert.equal(JSON.stringify(s.records[1]),snap);assert.equal(M.plan(s,d).rows[0].target,100);assert(M.valid(s));});
test('future goal starts later and is visible in future schedule',()=>{let s=state(make('a',1000,10),make('b',600,10,{start:end(8)}));let now=end(4),p=M.plan(s,M.liveDate(s,now));assert.equal(p.rows[0].alloc.gb,undefined);assert.equal(p.rows.find(r=>r.date===end(8)).alloc.gb,200);});
test('deleting older zero record does not reopen a past earning day in live plan',()=>{let s=state(make('a',1000,10));M.record(s,start,v(0));M.record(s,end(2),v(100));let now=end(4),d=M.liveDate(s,now),before=M.plan(s,d).rows[0].target;M.deleteRecord(s,start);assert.equal(M.liveDate(s,now),d);assert.equal(M.plan(s,d).rows[0].target,before);M.record(s,start,v(200));assert.equal(M.plan(s,d).rows[0].target,100);assert(M.valid(s));});
test('smoothing endpoints and intermediate targets match example',()=>{let s=state(make('a',40000,20),make('b',30000,30));for(let [q,a,b] of [[0,3000,1000],[50,2667,1667],[75,2500,2000],[100,2334,2333]]){s.settings.smoothing=q;let p=M.plan(s,start);assert(Math.abs(p.rows[0].target-a)<=1);assert(Math.abs(p.rows.at(-1).target-b)<=1);assert.equal(total(p,'ga'),40000);assert.equal(total(p,'gb'),30000);assert(p.rows.every(r=>r.date<=end(20)||!r.alloc.ga));assert.equal(M.planStats(p).total,70000);}});
test('earlier tight deadline gets higher initial pace then levels tail',()=>{let s=state(make('a',60000,10),make('b',20000,30));let p=M.plan(s,start,100);assert.deepEqual(p.rows.map(r=>r.target),[...Array(10).fill(6000),...Array(20).fill(1000)]);});
test('future releases cannot be funded early even at full smoothing',()=>{let s=state(make('a',10000,10),make('b',40000,10,{start:end(9)}));let p=M.plan(s,start,100);assert.equal(total(p,'ga'),10000);assert.equal(total(p,'gb'),40000);assert(p.rows.every(r=>r.date>=end(9)||!r.alloc.gb));assert(p.rows.slice(0,8).every(r=>r.target===1250));});
test('smoothing preserves weighted workdays, buffers and exact integer amounts',()=>{let s=state(make('a',40001,20,{buffer:2}),make('b',30001,30,{start:end(4)}));s.settings.rest=[end(5),end(8)];s.settings.weekend=1.5;for(let q of [1,37,75,100]){let p=M.plan(s,start,q);for(let g of s.goals){assert.equal(total(p,g.id),g.amount);assert(p.rows.every(r=>!r.alloc[g.id]||(r.date>=g.start&&r.date<=M.effective(g)&&r.weight>0)));}assert(p.rows.every(r=>Number.isSafeInteger(r.target)&&r.target===M.sum(Object.values(r.alloc))));}});
test('all strategies follow smoothed quotas when target is met',()=>{for(let strategy of ['smart','deadline','balanced','priority']){let s=state(make('a',40000,20,{priority:9}),make('b',30000,30,{priority:1}));s.settings.smoothing=75;s.settings.strategy=strategy;for(let i=0;i<30;i++){let d=end(i+1),p=M.plan(s,d),r=M.record(s,d,v(p.rows[0].target));assert.deepEqual(r.alloc,p.rows[0].alloc);}assert.equal(M.funded(s,'ga','',end(20)),40000);assert.equal(M.funded(s,'gb','',end(30)),30000);assert(M.valid(s));}});
test('smoothing changes do not rewrite history and zero income replans',()=>{let s=state(make('a',40000,20),make('b',30000,30));s.settings.smoothing=100;let r=M.record(s,start,v(0)),snapshot=JSON.stringify(r);let d=M.liveDate(s,start);assert(M.plan(s,d).rows[0].target>2334);s.settings.smoothing=50;assert.equal(JSON.stringify(s.records[0]),snapshot);assert(M.plan(s,d).rows[0].target>M.plan(s,d,100).rows[0].target);assert(M.valid(s));});
test('old settings and invalid smoothing validation',()=>{let s=state(make('a',100,2));delete s.settings.smoothing;assert(M.valid(s));assert.equal(M.plan(s,start).rows[0].target,50);for(let v of [-1,101,0.5,'50']){s.settings.smoothing=v;assert(!M.valid(s));}s.settings.smoothing=100;assert(M.valid(s));});
test('infeasible goals do not prevent balancing remaining goals',()=>{let s=state(make('a',100,1),make('b',101,5));s.settings.rest=[start];let p=M.plan(s,start,100);assert.deepEqual(p.impossible,['ga']);assert.equal(total(p,'gb'),101);assert.equal(p.rows[0].target,0);});
const dec4='2026-12-04',dec5=M.dateAt(dec4,1),dec6=M.dateAt(dec4,2);
function rentExample(){
 const s=state(make('Rent',80000,15,{start:dec4}),make('Other',40000,8,{start:dec4}));
 s.settings.smoothing=50;
 return s;
}
function freshPlan(s,date){
 const current={...s};
 delete current.smoothingPlan;
 return M.plan(current,date);
}
test('rent preview, frozen quotas and on-target allocations agree through both deadlines',()=>{
 let s=rentExample();
 const preview=M.plan(s,dec4).rows;
 assert.equal(M.plan(s,dec4,0).rows[0].alloc.gRent,6667);
 assert.deepEqual(preview[0].alloc,{gRent:3334,gOther:9000});
 assert.equal(preview[1].target,12333);
 assert.equal(preview[1].alloc.gRent,3333);
 for(let i=0;i<preview.length;i++){
  const row=preview[i];
  assert.deepEqual(M.plan(s,row.date).rows,preview.slice(i));
  const r=M.record(s,row.date,v(row.target));
  assert.equal(r.target,row.target);
  assert.deepEqual(r.quota,row.alloc);
  assert.deepEqual(r.alloc,row.alloc);
  s=JSON.parse(JSON.stringify(s));
  assert(M.valid(s));
 }
 assert.equal(M.funded(s,'gOther','','2026-12-08'),40000);
 assert.equal(M.funded(s,'gRent','','2026-12-15'),80000);
});
test('partial, extra, zero and equal-total redirected income start new schedules',()=>{
 for(const [cash,split] of [[12000,null],[13000,null],[0,null],[12333,{gRent:4000,gOther:8333}]]){
  const s=rentExample();
  M.record(s,dec4,v(12334));
  const r=M.record(s,dec5,v(cash),split);
  assert.equal(r.target,12333);
  assert.deepEqual(M.plan(s,dec6),freshPlan(s,dec6));
  const next=M.plan(s,dec6).rows;
  M.record(s,dec6,v(next[0].target));
  assert.deepEqual(M.plan(s,M.dateAt(dec6,1)).rows,next.slice(1));
 }
});
test('replay skips only elapsed dates with no planned income',()=>{
 for(const logRest of [false,true]){
  const s=rentExample();s.settings.rest=[dec5];s.settings.weekend=1.5;
  const preview=M.plan(s,dec4).rows;
  M.record(s,dec4,v(preview[0].target));
  if(logRest)M.record(s,dec5,v(0));
  assert.deepEqual(M.plan(s,dec6).rows,preview.slice(2));
 }
 const s=rentExample();
 M.record(s,dec4,v(12334));
 assert.deepEqual(M.plan(s,dec6),freshPlan(s,dec6));
});
test('edits, backfills and deletions recompute the plan and retain unrelated history',()=>{
 for(const mutate of [
  s=>M.edit(s,dec4,v(0),{}),s=>M.deleteRecord(s,dec4),s=>M.deleteGoal(s,'gOther'),
  s=>M.record(s,M.dateAt(dec4,-1),v(100),null,dec6)
 ]){
  const s=rentExample();
  M.record(s,dec4,v(12334));M.record(s,dec5,v(12333));
  mutate(s);
  assert.deepEqual(M.plan(s,dec6),freshPlan(s,dec6));
  assert.equal(s.records.find(r=>r.date===dec5).target,12333);
  assert(M.valid(s));
 }
});
test('goal and setting changes rebuild from outstanding balances',()=>{
 for(const mutate of [
  s=>s.settings.smoothing=75,s=>s.settings.weekend=2,s=>s.settings.rest.push(dec6),
  s=>s.goals[0].deadline=M.dateAt(dec4,14),s=>s.goals[0].status='paused',
  s=>s.goals.push(make('New',5555,15,{start:dec5}))
 ]){
  const s=rentExample();M.record(s,dec4,v(12334));
  const r=JSON.stringify(s.records);mutate(s);
  assert.deepEqual(M.plan(s,dec5),freshPlan(s,dec5));
  assert.equal(JSON.stringify(s.records),r);
 }
});
test('older backups start fresh and untrusted replay metadata cannot change balances',()=>{
 const s=rentExample();M.record(s,dec4,v(12334));
 const copy=JSON.parse(JSON.stringify(s));
 delete copy.smoothingPlan;
 assert(M.valid(copy));
 assert.equal(M.plan(copy,dec5).rows[0].alloc.gRent,3485);
 s.records[0].alloc={gRent:4000,gOther:8334};
 assert(M.valid(s));
 assert.deepEqual(M.plan(s,dec5),freshPlan(s,dec5));
 s.smoothingPlan.start='bad';assert(!M.valid(s));
});
console.log(`${count} tests passed`);
