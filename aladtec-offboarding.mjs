// Private service-binding adapter. Never exported through the public HTTP router.
const BASE='https://secure4.aladtec.com/gcems/index.php';
const decode=s=>String(s??'').replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
const plain=s=>decode(String(s??'').replace(/<[^>]*>/g,' ')).trim();
const attrs=s=>Object.fromEntries([...String(s).matchAll(/([\w:-]+)\s*=\s*(["'])(.*?)\2/gs)].map(m=>[m[1].toLowerCase(),decode(m[3])]));
const norm=s=>String(s??'').trim().toLowerCase();
const INACTIVE_VERIFY_DELAYS_MS=[0,250,750,1500,3000];
const sleep=ms=>ms?new Promise(resolve=>setTimeout(resolve,ms)):Promise.resolve();
export function parseMember(html,id){
 const input=name=>{for(const m of html.matchAll(/<input\b[^>]*>/gi)){const a=attrs(m[0]);if(a.name===name)return a.value||'';}return '';};
 const textarea=name=>{for(const m of html.matchAll(/<textarea\b([^>]*)>([\s\S]*?)<\/textarea>/gi)){if(attrs(m[1]).name===name)return plain(m[2]);}return '';};
 const selected=name=>{for(const m of html.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/gi)){if(attrs(m[1]).name!==name)continue;const options=[...m[2].matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/gi)];const chosen=options.filter(o=>/\bselected(?:\s|=|$)/i.test(o[1]));if(chosen.length===1)return attrs(chosen[0][1]).value; }return '';};
 const emails=[...html.matchAll(/<td\b(?=[^>]*\bclass=["'][^"']*\bemail-text-column\b)([^>]*)>([\s\S]*?)<\/td>/gi)].filter(m=>(attrs(m[1]).class||'').split(/\s+/).includes('email-text-column')).map(m=>norm(plain(m[2]))).filter(e=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
 const member={id:String(id),first_name:input('att_first_name'),last_name:input('att_last_name'),emails,njoems_id:textarea('att_10'),course_id:textarea('att_216'),active:selected('usr_is_active'),access_level:selected('usr_lvl'),payroll_profile:selected('payroll_profile')};
 if(!/id=["']memberform["']/.test(html)||!member.first_name||!member.last_name||!['0','1'].includes(member.active))throw Error('Aladtec member page could not be verified. Use the staff checklist.');
 return member;
}
export function validateMember(member,identity){
 if(!identity.njoems_id||!identity.course_id||!Array.isArray(identity.emails)||!identity.emails.length)throw Error('RMS needs the student OEMS ID, course OEMS ID, and verified email before matching Aladtec.');
 const mismatches=[member.njoems_id!==String(identity.njoems_id)?'student OEMS ID':'',member.course_id!==String(identity.course_id)?'course OEMS ID':'',!member.emails.some(e=>identity.emails.map(norm).includes(e))?'verified email':''].filter(Boolean);
 if(mismatches.length)throw Error('Aladtec email, student OEMS ID, and course must all match RMS. Missing or mismatched: '+mismatches.join(', ')+'. No access was changed.');
 if(member.access_level!=='19'||member.payroll_profile!=='2')throw Error('This is not an Academy-only Aladtec access/payroll profile. Staff must review shared employment access.');
 return member;
}
async function fingerprint(member){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(member))))).map(n=>n.toString(16).padStart(2,'0')).join('');}
export function createAladtecOffboarding(env,fetcher=fetch){
 async function session(){
  if(!env.ALADETEC_USERNAME||!env.ALADETEC_PASSWORD)throw Error('The existing Aladtec worker login is not configured.');
  const jar=new Map();let requests=0;
  async function request(url,options={}){
   if(++requests>30)throw Error('Aladtec request limit reached. Use the staff checklist.');
   const target=new URL(url,BASE);if(target.origin!==new URL(BASE).origin||target.pathname!=='/gcems/index.php')throw Error('Aladtec redirected outside the configured account. Sign in manually.');
   const headers=new Headers(options.headers||{});headers.set('User-Agent','GCEMS-Academy-Offboarding/1.0');headers.set('Cookie',[...jar].map(([k,v])=>`${k}=${v}`).join('; '));headers.set('Cache-Control','no-cache, no-store');headers.set('Pragma','no-cache');
   if(options.body instanceof URLSearchParams)headers.set('Content-Type','application/x-www-form-urlencoded; charset=UTF-8');
   const response=await fetcher(target.href,{...options,headers,redirect:'manual',signal:AbortSignal.timeout(15000)});
   const cookies=response.headers.getSetCookie?.()||response.headers.getAll?.('Set-Cookie')||[];
   for(const c of cookies){const pair=c.split(';')[0],i=pair.indexOf('=');if(i>0)jar.set(pair.slice(0,i).trim(),pair.slice(i+1));}
   if(response.status>=300&&response.status<400){const location=response.headers.get('Location');if(!location)throw Error('Aladtec redirect was incomplete.');return request(new URL(location,target).href);}
   if(!response.ok)throw Error(`Aladtec request failed (${response.status}).`);
   const text=await response.text();if(text.length>6000000)throw Error('Aladtec response exceeded the verification limit.');
   if(/name=["']msg_agree["']|captcha|multi.factor authentication/i.test(text))throw Error('Aladtec requires a notice, agreement, or login verification. Complete it manually; nothing was accepted automatically.');
   return text;
  }
  const url=BASE+'?action=manage_members_view_member_list';let html=await request(url);
  if(/id=["']submit_login_form["']/.test(html)){
   const form=html.match(/<form\b[^>]*id=["']submit_login_form["'][\s\S]*?<\/form>/i)?.[0];if(!form)throw Error('Aladtec login form changed.');
   const body=new URLSearchParams();for(const m of form.matchAll(/<input\b[^>]*>/gi)){const a=attrs(m[0]);if(a.name)body.set(a.name,a.value||'');}
   body.set('username',env.ALADETEC_USERNAME);body.set('password',env.ALADETEC_PASSWORD);body.set('sub-action','manage_members_view_member_list');
   const action=attrs(form.slice(0,form.indexOf('>')+1)).action||BASE+'?action=login';html=await request(new URL(action,BASE).href,{method:'POST',body,headers:{Referer:url}});
   if(!/id=["']submit_login_form["']/.test(html))html=await request(url);
  }
  if(/id=["']submit_login_form["']/.test(html))throw Error('Aladtec worker login returned the sign-in form; the saved credentials did not establish a session.');
  if(!/manage_members_view_member_list|mr_grid/.test(html))throw Error(/action invalid|unregistered action/i.test(plain(html))?'The saved Aladtec worker login is signed in, but Member Database is unavailable to that account. An administrator must update its access or use the checklist.':'Aladtec Member Database could not be verified. Use the staff checklist.');
  return async(action,params={},options={})=>{const u=new URL(BASE);u.search=new URLSearchParams({action,...params});const html=await request(u.href,options);if(/id=["']submit_login_form["']/.test(html))throw Error('Aladtec session expired.');return html;};
 }
 async function find(read,identity){
  const candidates=new Map();
  for(const filter of ['g_all','g_inactive']){
   let pages=1;
   for(let page=1;page<=pages;page++){
    const body=new URLSearchParams({'data[selected_filter_id]':filter,page:String(page),rows:'500',sidx:'th-MEMBER_NAME',sord:'asc'});for(const col of ['9','1','3','10','216'])body.append('data[cols_to_show][]',col);
    let data;try{data=JSON.parse(await read('manage_member_roster_qactions',{qact:'7'},{method:'POST',body}));}catch(e){throw Error('Aladtec member lookup could not be read. Use the staff checklist.');}
    if(!Array.isArray(data.rows)||!Number.isFinite(Number(data.total)))throw Error('Aladtec member lookup format changed.');pages=Number(data.total);if(pages>5)throw Error('Aladtec member list exceeds the automatic matching limit.');
    for(const row of data.rows){
     const cells=Array.isArray(row.cell)?row.cell:Object.values(row.cell||{});
     const emails=[...new Set(cells.flatMap(cell=>plain(typeof cell==='string'?cell:JSON.stringify(cell)).match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)||[]).map(norm))].sort();
     if(identity.emails.some(e=>emails.includes(norm(e)))){const id=String(row.id||'').replace(/^stfrow_/,'');if(/^\d+$/.test(id))candidates.set(id,{id,emails});}
    }
   }
  }
  if(candidates.size!==1)throw Error(candidates.size?'Multiple Aladtec accounts match this email. Staff review is required.':'No unique Aladtec account matched the verified RMS emails. Use the staff checklist.');
  return [...candidates.values()][0];
 }
  async function activeRoster() {
    const read = await session(), employees = [], excluded = [], seenMembers = new Set(), oemsCounts = new Map(), serviceMemberIds = new Set(["345"]);
    let pages = 1, skippedMissingOems = 0, skippedServiceAccounts = 0;
    for (let page = 1; page <= pages; page++) {
      const body = new URLSearchParams({ "data[selected_filter_id]": "g_all", page: String(page), rows: "500", sidx: "th-MEMBER_NAME", sord: "asc" });
      for (let col = 1; col <= 30; col++) body.append("data[cols_to_show][]", String(col));
      let data;
      try {
        data = JSON.parse(await read("manage_member_roster_qactions", { qact: "7" }, { method: "POST", body }));
      } catch {
        throw Error("Aladtec active roster could not be read. No employee eligibility was changed.");
      }
      if (!Array.isArray(data.rows) || !Number.isFinite(Number(data.total))) throw Error("Aladtec active roster format changed. No employee eligibility was changed.");
      pages = Number(data.total);
      if (pages < 1 || pages > 5) throw Error("Aladtec active roster exceeded the automatic safety limit. No employee eligibility was changed.");
      for (const row of data.rows) {
        const memberId = String(row.id || "").replace(/^stfrow_/, "");
        if (!/^\d{1,10}$/.test(memberId) || seenMembers.has(memberId)) throw Error("Aladtec active roster contained an invalid or duplicate member. No employee eligibility was changed.");
        seenMembers.add(memberId);
        const cells = Array.isArray(row.cell) ? row.cell : Object.values(row.cell || {}), texts = cells.map((cell) => plain(typeof cell === "string" ? cell : JSON.stringify(cell)));
        const emails = [...new Set(texts.flatMap((value) => value.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || []).map(norm))].sort();
        const oemsIds = [...new Set(texts.flatMap((value) => value.match(/\b[56]\d{5}\b/g) || []))];
        const fields = texts.filter(Boolean);
        if (serviceMemberIds.has(memberId)) {
          skippedServiceAccounts++;
          excluded.push({ member_id: memberId, email: emails[0] || "", reason: "service_account", fields: fields.slice(0, 12) });
          continue;
        }
        if (oemsIds.length !== 1) {
          skippedMissingOems++;
          excluded.push({ member_id: memberId, email: emails[0] || "", reason: "missing_or_ambiguous_oems", fields: fields.slice(0, 8) });
          continue;
        }
        oemsCounts.set(oemsIds[0], (oemsCounts.get(oemsIds[0]) || 0) + 1);
        const oemsIndex = fields.indexOf(oemsIds[0]), expiresText = fields.slice(oemsIndex + 1).find((value) => { const parsed = Date.parse(value), year = Number.isFinite(parsed) ? new Date(parsed).getUTCFullYear() : 0; return year >= 2020 && year <= 2040; }) || "", expiresDate = expiresText ? new Date(expiresText) : null, certificationExpiresOn = expiresDate && Number.isFinite(expiresDate.getTime()) ? expiresDate.toISOString().slice(0, 10) : "";
        employees.push({ member_id: memberId, njoems_id: oemsIds[0], email: emails[0] || "", first_name: fields[1] || "", last_name: fields[2] || "", certification_expires_on: certificationExpiresOn, diagnostic_fields: fields.slice(0, 8) });
      }
    }
    const duplicateRows = employees.filter((employee) => oemsCounts.get(employee.njoems_id) > 1), eligible = employees.filter((employee) => oemsCounts.get(employee.njoems_id) === 1).map(({ diagnostic_fields, ...employee }) => employee), skippedDuplicateOems = duplicateRows.length;
    for (const employee of duplicateRows) excluded.push({ member_id: employee.member_id, njoems_id: employee.njoems_id, email: employee.email, reason: "duplicate_oems", fields: employee.diagnostic_fields });
    if (eligible.length < 10) throw Error("Aladtec active roster was unexpectedly small after excluding employees without a unique NJ OEMS ID. No employee eligibility was changed.");
    return { employees: eligible, roster_rows: seenMembers.size, skipped_missing_oems: skippedMissingOems, skipped_service_accounts: skippedServiceAccounts, skipped_duplicate_oems: skippedDuplicateOems, excluded };
  }
 async function member(read,id,identity,lookup){
  if(!/^\d{1,10}$/.test(String(id)))throw Error('Invalid Aladtec member number.');
  const matched=lookup||await find(read,identity);if(matched.id!==String(id))throw Error('Aladtec email now identifies a different member. Preview again.');
  const m=parseMember(await read('manage_members_view_member_information',{target_user_id:String(id)}),id);
  // Read-only member profiles may omit the editable email table. The exact-email
  // roster lookup belongs to this same member ID and is refreshed before every action.
  if(!m.emails.length)m.emails=matched.emails;
  return validateMember(m,identity);
 }
 async function verifyInactive(read,id,identity,lookup){
  for(const delay of INACTIVE_VERIFY_DELAYS_MS){await sleep(delay);const after=await member(read,id,identity,lookup);if(after.active==='0')return after;}
  throw Error('Aladtec did not verify Inactive. Review the member manually before retrying.');
 }
 return {
  activeRoster,
  async reviewedStatus(identity,id){
   if(!/^\d{1,10}$/.test(String(id))||!identity.njoems_id||!identity.course_id)throw Error('Reviewed member ID and OEMS identifiers are required.');
   const read=await session(),m=parseMember(await read('manage_members_view_member_information',{target_user_id:String(id)}),id);
   if(m.njoems_id!==String(identity.njoems_id)||m.course_id!==String(identity.course_id))throw Error('Reviewed member OEMS identifiers changed. Staff review required.');
   return {member_id:m.id,active:m.active,first_name:m.first_name,last_name:m.last_name};
  },
  async preview(identity){validateMember({njoems_id:String(identity.njoems_id),course_id:String(identity.course_id),emails:identity.emails||[],access_level:'19',payroll_profile:'2'},identity);const read=await session();const matched=await find(read,identity);const m=await member(read,matched.id,identity,matched);return {...m,fingerprint:await fingerprint(m)};},
  async deactivate(identity,review){
   if(review?.confirmed!==true)throw Error('Explicit deactivation review is required.');const read=await session(),m=await member(read,review.member_id,identity);
   if(m.active==='0')return {member_id:m.id,status:'inactive',already_inactive:true};
   if(await fingerprint(m)!==review.fingerprint)throw Error('The Aladtec member changed after review. Preview it again before deactivation.');
   const memberUrl=new URL(BASE);memberUrl.search=new URLSearchParams({action:'manage_members_view_member_information',target_user_id:m.id});
   await read('manage_member_make_inactive',{stf_id:m.id},{headers:{Referer:memberUrl.href}});
   // Inactivated members can disappear from the caller's roster filters. Verify
   // the exact member just changed, retaining the email match made before the action.
   await verifyInactive(read,m.id,identity,{id:m.id,emails:m.emails});
   return {member_id:m.id,status:'inactive',already_inactive:false};
  }
 };
}
