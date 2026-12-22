import test from 'node:test';import assert from 'node:assert/strict';
import {createAladtecOffboarding} from './aladtec-offboarding.mjs';
const identity={emails:['student@example.org'],njoems_id:'1234',course_id:'5678'};
function fixture(){let active='1',level='19',profile='2',email='student@example.org',duplicates=false,mutations=0,lost=false,force=false,redirect=false,readonly=false,hideInactive=false;
 const html=()=>`<form id="memberform"><input name="att_first_name" value="Test"><input name="att_last_name" value="Student"><select name="usr_is_active"><option value="${active}" selected="selected">Status</option></select><select name="usr_lvl"><option value="${level}" selected>Role</option></select><select name="payroll_profile"><option value="${profile}" selected>Payroll</option></select><table><tr><td class="email-containing-td"><table><tr><td class="${readonly?'readonly-email':'email-text-column'}">${email}<span></span></td></tr></table></td></tr></table><textarea name="att_10">1234</textarea><textarea name="att_216">5678</textarea></form>`;
 const fetcher=async url=>{const u=new URL(url),action=u.searchParams.get('action');if(redirect)return new Response('',{status:302,headers:{Location:'https://unexpected.example/login'}});if(force)return new Response('<input name="msg_agree" value="notice">');if(action==='manage_members_view_member_list')return new Response('mr_grid');if(action==='manage_member_roster_qactions')return Response.json({total:1,rows:[...(hideInactive&&active==='0'?[]:[{id:'stfrow_42',cell:[email]}]),...(duplicates?[{id:'stfrow_43',cell:[email]}]:[])]});if(action==='manage_members_view_member_information')return new Response(html());if(action==='manage_member_make_inactive'){mutations++;active='0';if(lost)throw Error('lost response');return new Response('done');}throw Error('Unexpected action');};
 const client=createAladtecOffboarding({ALADETEC_USERNAME:'fixture',ALADETEC_PASSWORD:'fixture'},fetcher);
 return {client,count:()=>mutations,change:()=>{email='changed@example.org';},employee:()=>{profile='1';},duplicate:()=>{duplicates=true;},lost:()=>{lost=true;},forced:()=>{force=true;},redirect:()=>{redirect=true;},readonly:()=>{readonly=true;},hideInactive:()=>{hideInactive=true;}};
}
test('deactivation requires reviewed exact identity and verifies inactive after ordinary member action',async()=>{const f=fixture(),p=await f.client.preview(identity);assert.equal(f.count(),0);const r=await f.client.deactivate(identity,{member_id:p.id,fingerprint:p.fingerprint,confirmed:true});assert.equal(r.status,'inactive');assert.equal(f.count(),1);await f.client.deactivate(identity,{member_id:p.id,fingerprint:p.fingerprint,confirmed:true});assert.equal(f.count(),1);});
test('no action without explicit review, with stale identity, or shared employee profile',async()=>{const f=fixture(),p=await f.client.preview(identity);await assert.rejects(f.client.deactivate(identity,{member_id:p.id,fingerprint:p.fingerprint}),/Explicit/);f.change();await assert.rejects(f.client.deactivate(identity,{member_id:p.id,fingerprint:p.fingerprint,confirmed:true}),/must all match|No unique/);assert.equal(f.count(),0);const g=fixture();g.employee();await assert.rejects(g.client.preview(identity),/not an Academy-only/);assert.equal(g.count(),0);});
test('duplicate matching emails cannot choose an arbitrary member',async()=>{const f=fixture();f.duplicate();await assert.rejects(f.client.preview(identity),/Multiple/);assert.equal(f.count(),0);});
test('uncertain response is not retried and later read verifies inactive without repeating deletion',async()=>{const f=fixture(),p=await f.client.preview(identity);f.lost();await assert.rejects(f.client.deactivate(identity,{member_id:p.id,fingerprint:p.fingerprint,confirmed:true}),/lost response/);assert.equal(f.count(),1);const r=await f.client.deactivate(identity,{member_id:p.id,fingerprint:p.fingerprint,confirmed:true});assert.equal(r.already_inactive,true);assert.equal(f.count(),1);});
test('forced notices and foreign redirects stop without accepting agreements or forwarding credentials',async()=>{const f=fixture();f.forced();await assert.rejects(f.client.preview(identity),/nothing was accepted/);const g=fixture();g.redirect();await assert.rejects(g.client.preview(identity),/outside the configured account/);});

test('read-only profiles verify exact email from the freshly matched member roster',async()=>{const f=fixture();f.readonly();const p=await f.client.preview(identity);assert.deepEqual(p.emails,identity.emails);f.change();await assert.rejects(f.client.deactivate(identity,{member_id:p.id,fingerprint:p.fingerprint,confirmed:true}),/No unique/);assert.equal(f.count(),0);});
test('email substrings cannot identify a member',async()=>{const f=fixture();await assert.rejects(f.client.preview({...identity,emails:['dent@example.org']}),/No unique/);assert.equal(f.count(),0);});

test('post-action verification reads the exact member even when inactive accounts disappear from roster filters',async()=>{const f=fixture();f.readonly();f.hideInactive();const p=await f.client.preview(identity);const r=await f.client.deactivate(identity,{member_id:p.id,fingerprint:p.fingerprint,confirmed:true});assert.equal(r.status,'inactive');assert.equal(f.count(),1);const status=await f.client.reviewedStatus(identity,p.id);assert.equal(status.active,'0');assert.equal(f.count(),1);});

test('eventually consistent inactive status is verified without repeating the mutating request',async()=>{
 let state='1',memberReads=0,mutations=0;
 const html=active=>`<form id="memberform"><input name="att_first_name" value="Test"><input name="att_last_name" value="Student"><select name="usr_is_active"><option value="${active}" selected>Status</option></select><select name="usr_lvl"><option value="19" selected>Role</option></select><select name="payroll_profile"><option value="2" selected>Payroll</option></select><td class="email-text-column">student@example.org</td><textarea name="att_10">1234</textarea><textarea name="att_216">5678</textarea></form>`;
 const fetcher=async(url,options={})=>{const u=new URL(url),action=u.searchParams.get('action');assert.equal(new Headers(options.headers).get('Cache-Control'),'no-cache, no-store');if(action==='manage_members_view_member_list')return new Response('mr_grid');if(action==='manage_member_roster_qactions')return Response.json({total:1,rows:[{id:'stfrow_42',cell:['student@example.org']}]});if(action==='manage_members_view_member_information'){memberReads++;const active=state==='pending'&&memberReads>=4?'0':'1';return new Response(html(active));}if(action==='manage_member_make_inactive'){assert.equal(new Headers(options.headers).get('Referer'),'https://secure4.aladtec.com/gcems/index.php?action=manage_members_view_member_information&target_user_id=42');mutations++;state='pending';return new Response('done');}throw Error('Unexpected action');};
 const client=createAladtecOffboarding({ALADETEC_USERNAME:'fixture',ALADETEC_PASSWORD:'fixture'},fetcher),p=await client.preview(identity),r=await client.deactivate(identity,{member_id:p.id,fingerprint:p.fingerprint,confirmed:true});
 assert.equal(r.status,'inactive');assert.equal(mutations,1);assert.equal(memberReads,4);
});

test('active roster preserves names, expiration, and all production exclusions', async () => {
 const rows=Array.from({length:14},(_,i)=>({
   id:`stfrow_${100+i}`,
   cell:[`Employee ${i}`,`First${i}`,`Last${i}`,`staff${i}@example.org`,String(600000+i),'06/30/2028'],
 }));
 rows[12].cell[4]=rows[13].cell[4];
 rows.push({id:'stfrow_345',cell:['Service','Service','Account','service@example.org','600980']});
 rows.push({id:'stfrow_200',cell:['No credential','Unknown','Credential','unknown@example.org']});
 const fetcher=async (url,opts)=>{
   const action=new URL(url).searchParams.get('action');
   if(action==='manage_members_view_member_list')return new Response('mr_grid');
   if(action==='manage_member_roster_qactions'){
     assert.equal(new URLSearchParams(opts.body).getAll('data[cols_to_show][]').length,30);
     return Response.json({total:1,rows});
   }
   throw Error('Unexpected action');
 };
 const client=createAladtecOffboarding({ALADETEC_USERNAME:'fixture',ALADETEC_PASSWORD:'fixture'},fetcher);
 const result=await client.activeRoster();
 assert.equal(result.employees.length,12);
 assert.deepEqual(result.employees[0],{member_id:'100',njoems_id:'600000',email:'staff0@example.org',first_name:'First0',last_name:'Last0',certification_expires_on:'2028-06-30'});
 assert.equal(result.skipped_duplicate_oems,2);
 assert.equal(result.skipped_service_accounts,1);
 assert.equal(result.skipped_missing_oems,1);
 rows.pop();
 rows[1].id=rows[0].id;
 await assert.rejects(()=>client.activeRoster(),/duplicate member/);
});
