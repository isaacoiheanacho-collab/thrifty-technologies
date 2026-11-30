(function () {
  'use strict';
  const api = window.ROSCA_API.api;
  const role = document.body.dataset.role;
  const $ = (id) => document.getElementById(id);
  const state = { user: null, branch: null, branches: [], memberships: [], selectedTenant: null, schedule: [], tenants: [], contributions: [], payouts: [], configs: [] };
  const money = (p) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format((Number(p || 0) / 100));
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const date = (v) => v ? new Date(v).toLocaleDateString('en-GB') : '—';
  const status = (v) => '<span class="status status-' + esc(String(v || '').toLowerCase()) + '">' + esc(v || 'unknown').replaceAll('_',' ') + '</span>';
  function toast(message, error) { const el=$('toast'); if(!el)return; el.textContent=message; el.className='toast show'+(error?' error':''); setTimeout(()=>el.className='toast',3500); }
  function showView(name) {
    document.querySelectorAll('[data-view-panel]').forEach(x=>x.hidden=x.dataset.viewPanel!==name);
    document.querySelectorAll('[data-view]').forEach(x=>x.classList.toggle('active',x.dataset.view===name));
    const title=document.querySelector('[data-page-title]'); if(title) title.textContent=name.charAt(0).toUpperCase()+name.slice(1);
    if(role==='BRANCH_ADMIN' && state.branch) loadBranchView(name).catch(e=>toast(e.message,true));
    if(role==='MEMBER' && state.selectedTenant) loadSaverView(name).catch(e=>toast(e.message,true));
    if(role==='SUPER_ADMIN') loadSuperView(name).catch(e=>toast(e.message,true));
  }
  async function logout() {
    try { const refreshToken=window.ROSCA_API.getRefreshToken(); if(refreshToken) await api('/api/auth/logout',{method:'POST',body:{refreshToken}}); } catch(_) {}
    window.ROSCA_API.clearTokens(); location.href='/';
  }
  async function boot() {
    if(!window.ROSCA_API.getAccessToken()) { location.href='/'; return; }
    try { state.user=await api('/api/users/me'); }
    catch(e){ toast('Could not load your account: '+e.message,true); return; }
    if(state.user.role!==role && !(role==='MEMBER' && state.user.role==='MEMBER')) { location.href=window.ROSCA_API.homeForRole(state.user.role); return; }
    const name=$('account-name'); if(name) name.textContent=state.user.fullName||state.user.phone;
    if($('profile-name'))$('profile-name').value=state.user.fullName||'';
    if($('profile-email'))$('profile-email').value=state.user.email||'';
    if($('profile-name'))$('profile-name').value=state.user.fullName||'';
    if($('profile-email'))$('profile-email').value=state.user.email||'';
    document.querySelectorAll('[data-logout]').forEach(b=>b.addEventListener('click',logout));
    document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>showView(b.dataset.view)));
    const refresh=$('refresh'); if(refresh) refresh.addEventListener('click',()=>showView(currentView()));
    if(role==='BRANCH_ADMIN') await initBranch();
    if(role==='MEMBER') await initSaver();
    if(role==='SUPER_ADMIN') await initSuper();
    if(window.ROSCANotifications) window.ROSCANotifications.start().catch(()=>{});
    const first=document.querySelector('[data-view].active')?.dataset.view || (role==='BRANCH_ADMIN'?'overview':role==='MEMBER'?'overview':'overview');
    showView(first);
  }
  function currentView(){return document.querySelector('[data-view].active')?.dataset.view||'overview';}
  function table(headers, rows) {
    if(!rows.length) return '<div class="empty">No records to show yet.</div>';
    return '<div class="table-wrap"><table><thead><tr>'+headers.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
  }
  function row(cells){return '<tr>'+cells.map(c=>'<td>'+c+'</td>').join('')+'</tr>';}
  function card(label,value,sub=''){return '<article class="metric"><span>'+label+'</span><strong>'+value+'</strong><small>'+sub+'</small></article>';}
  function renderError(id,e){if($(id))$(id).innerHTML='<div class="notice error">'+esc(e.message||'Unable to load data')+'</div>';}

  // Branch Admin
  async function initBranch(){
    state.branches=await api('/api/branches/mine');
    if(!state.branches.length){$('branch-content').innerHTML='<div class="notice">No branch is linked to this administrator yet.</div>';return;}
    const select=$('branch-select');
    select.innerHTML=state.branches.map(b=>'<option value="'+esc(b.id)+'">'+esc(b.name)+' · '+esc(b.status)+'</option>').join('');
    select.addEventListener('change',async()=>{state.branch=state.branches.find(b=>b.id===select.value);await loadBranchView(currentView());});
    state.branch=state.branches[0]; select.value=state.branch.id;
    if($('branch-name')) $('branch-name').textContent=state.branch.name;
    // The branch slug is the stable public address used by the saver joining journey.
    const publicSlug=state.branch.slug;
    const publicUrl=publicSlug ? new URL('/join/'+encodeURIComponent(publicSlug),window.location.origin).toString() : '';
    if($('branch-public-slug')) $('branch-public-slug').textContent=publicSlug ? 'Community address: /join/'+publicSlug+' · '+(state.branch.status==='active'?'Public page is live':'Branch status: '+String(state.branch.status||'pending')+' — public joining becomes available after platform approval') : 'A public address has not been assigned yet.';
    if($('branch-public-url')) $('branch-public-url').value=publicUrl;
    if($('open-branch-public-url')) { $('open-branch-public-url').href=publicUrl || '#'; $('open-branch-public-url').hidden=!publicUrl; }
    if($('copy-branch-public-url')) $('copy-branch-public-url').onclick=async()=>{
      if(!publicUrl)return toast('This branch has no public address yet.',true);
      try { await navigator.clipboard.writeText(publicUrl); toast('Public community link copied'); }
      catch(_) { $('branch-public-url').focus(); $('branch-public-url').select(); toast('Select and copy the community link'); }
    };
  }
  async function loadBranchView(view){
    if(!state.branch)return;
    if(view==='overview'||view==='analytics'){
      const d=await api('/api/branch-admin/stats/branch/'+state.branch.id);
      $('branch-metrics').innerHTML=[
        card('Circle configurations',d.configurations.total,d.configurations.active+' active'),
        card('Occupied positions',d.membership.occupied_positions,d.membership.verified_members+' verified'),
        card('Contributions received',d.contributions.received_contributions,money(d.contributions.received_amount_pence)),
        card('Net payouts paid',d.payouts.paid_payouts,money(d.payouts.net_paid_pence))
      ].join(''); if($('branch-metrics-analytics')) $('branch-metrics-analytics').innerHTML=$('branch-metrics').innerHTML;
      const branchStatusMarkup=table(['Tenant status','Groups'],(d.tenantsByStatus||[]).map(x=>row([esc(x.status),x.count]))); $('branch-statuses').innerHTML=branchStatusMarkup; if($('branch-statuses-analytics'))$('branch-statuses-analytics').innerHTML=branchStatusMarkup;
    }
    if(view==='tenants'||view==='overview'){
      state.tenants=await api('/api/branch-admin/operations/tenants?branchId='+state.branch.id+'&limit=100');
      const tenantMarkup=table(['Circle','Configuration','Status','Members','Verified','Action'],state.tenants.map(t=>row([
        '#'+t.tenant_sequence+' · '+esc(t.id.slice(0,8)),esc(t.configuration_name),status(t.status),t.occupied_positions+'/'+t.capacity,t.verified_members+'/'+t.capacity,
        '<button class="small" data-tenant="'+esc(t.id)+'">View schedule</button>'
      ]))); $('tenant-table').innerHTML=tenantMarkup; if($('tenant-table-list'))$('tenant-table-list').innerHTML=tenantMarkup;
    }
    if(view==='kyc'){
      const records=await api('/api/kyc/branch/'+state.branch.id+'/pending');
      $('branch-kyc').innerHTML=table(['Saver','Circle','Position','Provider reference','Submitted','Actions'],records.map(k=>row([esc(k.full_name),k.tenant_sequence,k.position,esc(k.provider_reference),date(k.submitted_at),'<button class="small" data-kyc="'+esc(k.tenant_id)+'" data-member="'+esc(k.tenant_member_id)+'" data-decision="approved">Approve</button> <button class="small danger" data-kyc="'+esc(k.tenant_id)+'" data-member="'+esc(k.tenant_member_id)+'" data-decision="rejected">Reject</button>'])));
    }
    if(view==='contributions'){
      state.contributions=await api('/api/branch-admin/operations/contributions?branchId='+state.branch.id+'&limit=100');
      $('contribution-table').innerHTML=table(['Saver','Circle','Period','Amount','Status','Actions','Receipt'],state.contributions.map(c=>{
        let actions='';
        if(c.status==='pending') actions='<button class="small" data-contrib="'+esc(c.id)+'" data-status="received">Confirm received</button> <button class="small danger" data-contrib="'+esc(c.id)+'" data-status="failed">Failed</button>';
        if(c.status==='received') actions='<button class="small" data-contrib="'+esc(c.id)+'" data-status="reconciled">Reconcile</button>';
        return row([esc(c.full_name),esc(c.tenant_id.slice(0,8)),c.period_number,money(c.amount_pence),status(c.status),actions,'<button class="small" data-receipts="contribution" data-id="'+esc(c.id)+'">Receipt</button>']);
      }));
    }
    if(view==='payouts'){
      if(!state.tenants.length)state.tenants=await api('/api/branch-admin/operations/tenants?branchId='+state.branch.id+'&limit=100');
      state.payouts=await api('/api/branch-admin/operations/payouts?branchId='+state.branch.id+'&limit=100');
      $('payout-table').innerHTML=table(['Recipient','Position','Gross','TVC','Fee','Net','Status','Actions','Receipt'],state.payouts.map(p=>{
        let actions='';
        if(['pending','failed','reversed'].includes(p.status)) actions='<button class="small" data-payout="'+esc(p.id)+'" data-status="approved">Approve</button>';
        if(p.status==='approved') actions='<button class="small" data-payout="'+esc(p.id)+'" data-status="paid">Mark paid</button> <button class="small danger" data-payout="'+esc(p.id)+'" data-status="failed">Failed</button>';
        return row([esc(p.full_name),p.collection_position,money(p.gross_pool_pence),money(p.tvc_adjustment_pence),money(p.platform_fee_pence),money(p.net_payout_pence),status(p.status),actions,p.payout_id?'<button class="small" data-receipts="payout" data-id="'+esc(p.payout_id)+'">Receipt</button>':'—']);
      }));
      $('receipt-record').innerHTML='<option value="">Select paid payout</option>'+state.payouts.filter(p=>p.payout_id).map(p=>'<option value="payout:'+esc(p.payout_id)+'">Position '+p.collection_position+' · '+money(p.net_payout_pence)+'</option>').join('');
      $('payout-tenant').innerHTML=state.tenants.map(t=>'<option value="'+esc(t.id)+'">#'+t.tenant_sequence+' · '+esc(t.configuration_name)+'</option>').join('');
    }
    if(view==='branch-settings'){
      const pair=await Promise.all([api('/api/branches/'+state.branch.id+'/settings'),api('/api/branches/'+state.branch.id+'/admins')]);
      const settings=pair[0],admins=pair[1];
      $('branch-setting-name').value=settings.name;
      $('branch-setting-email').value=settings.contact_email||'';
      $('branch-setting-phone').value=settings.contact_phone||'';
      $('branch-setting-description').value=settings.description||'';
      $('branch-admins').innerHTML=table(['Administrator','Phone','Email','Status','Access'],admins.map(a=>row([esc(a.full_name),esc(a.phone_e164),esc(a.email||'—'),status(a.status),a.id===state.user.id?'Current account':'<button class="small" data-admin-user="'+esc(a.id)+'" data-admin-status="'+(a.status==='active'?'inactive':'active')+'">'+(a.status==='active'?'Deactivate':'Reactivate')+'</button>'])));
    }
    if(view==='configurations'){
      state.configs=await api('/api/circle-configurations/branch/'+state.branch.id);
      $('configuration-table').innerHTML=table(['Name','Contribution','Frequency','Capacity','Maintenance fee','Public join'],state.configs.map(c=>row([
        esc(c.name),money(c.contribution_amount_pence),esc(c.frequency),c.max_co_savers,(Number(c.maintenance_fee_bps)/100).toFixed(2)+'%',c.public_join_enabled?'Enabled':'Disabled'
      ])));
    }
  }
  async function branchAction(e){
    const a=e.target.closest('[data-admin-user]');if(a){await api('/api/branches/'+state.branch.id+'/admins/'+a.dataset.adminUser,{method:'PATCH',body:{status:a.dataset.adminStatus}});toast('Branch administrator access updated');return loadBranchView('branch-settings');}
    const k=e.target.closest('[data-kyc]');
    if(k){const decision=k.dataset.decision;await api('/api/tenants/'+k.dataset.kyc+'/members/'+k.dataset.member+'/verification',{method:'PATCH',body:{onboardingStatus:decision,verificationStatus:decision}});toast('Member verification updated');return loadBranchView('kyc');}
    const c=e.target.closest('[data-contrib]');
    if(c){let paymentReference=null;if(c.dataset.status==='received')paymentReference=prompt('Enter the payment reference:');if(c.dataset.status==='received'&&!paymentReference)return;
      await api('/api/contributions/'+c.dataset.contrib+'/status',{method:'PATCH',body:{status:c.dataset.status,...(paymentReference?{paymentReference}:{})}});toast('Contribution updated');return loadBranchView('contributions');}
    const p=e.target.closest('[data-payout]');
    if(p){const body={status:p.dataset.status};if(p.dataset.status==='paid'){body.paymentReference=prompt('Enter the bank transfer/payment reference:');body.paymentProvider='manual';if(!body.paymentReference)return;}
      await api('/api/branch-admin/payouts/intents/'+p.dataset.payout+'/status',{method:'PATCH',body});toast('Payout updated');return loadBranchView('payouts');}
    const t=e.target.closest('[data-tenant]');if(t){const d=await api('/api/branch-admin/operations/tenants/'+t.dataset.tenant);$('tenant-detail').innerHTML='<h3>Circle #'+d.tenant_sequence+'</h3>'+table(['Position','Member','Phone','Onboarding','Verification'],d.members.map(m=>row([m.position,esc(m.full_name),esc(m.phone_e164),status(m.onboarding_status),status(m.verification_status)])))+'<h4>Schedule</h4>'+table(['Period','Due','Status','Payout'],d.schedule.map(s=>row([s.period_number,date(s.due_at),status(s.status),status(s.payout_status)])));$('tenant-modal').hidden=false;}
  }
  document.addEventListener('click',e=>{if(role==='BRANCH_ADMIN')branchAction(e).catch(x=>toast(x.message,true));});
  $('create-config')?.addEventListener('submit',async e=>{
    e.preventDefault();const amount=Math.round(Number($('config-amount').value)*100);
    try{await api('/api/circle-configurations',{method:'POST',body:{branchId:state.branch.id,name:$('config-name').value.trim(),contributionAmountPence:amount,frequency:$('config-frequency').value,capacity:Number($('config-capacity').value),publicJoinEnabled:$('config-public').checked}});toast('Circle configuration created');e.target.reset();await loadBranchView('configurations');}catch(x){toast(x.message,true);}
  });
  $('create-payout')?.addEventListener('submit',async e=>{
    e.preventDefault();try{const d=await api('/api/branch-admin/payouts/intents',{method:'POST',body:{tenantId:$('payout-tenant').value,collectionPosition:Number($('payout-position').value)}});toast('Payout intent '+d.status+' · net '+money(d.net_payout_pence));await loadBranchView('payouts');}catch(x){toast(x.message,true);}
  });

  // Saver
  async function initSaver(){
    const [memberships,contributions,ledger,payouts]=await Promise.all([
      api('/api/saver/memberships'),api('/api/saver/contributions'),api('/api/saver/ledger'),api('/api/saver/payouts')
    ]);
    state.memberships=memberships;state.contributions=contributions;state.ledger=ledger;state.payouts=payouts;
    $('membership-select').innerHTML=memberships.map(m=>'<option value="'+esc(m.tenant_id)+'">Circle #'+esc(m.tenant_sequence)+' · '+esc(m.configuration_name)+' · '+esc(m.tenant_status)+'</option>').join('');
    if(memberships.length){state.selectedTenant=memberships[0].tenant_id;$('membership-select').value=state.selectedTenant;}
    $('membership-select').addEventListener('change',()=>{state.selectedTenant=$('membership-select').value;showView(currentView());});
    $('saver-summary').innerHTML=[
      card('My circles',memberships.length,'Memberships'),
      card('Contributions',contributions.length,'Recorded'),
      card('Ledger entries',ledger.length,'Account history'),
      card('Payouts',payouts.length,'Payout history')
    ].join('');
  }
  async function loadSaverView(view){
    if(view==='overview'||view==='circle'||view==='contribute'||view==='renewal'){
      const m=state.memberships.find(x=>x.tenant_id===state.selectedTenant);if(!m)return;
      const [progress,schedule]=await Promise.all([
        api('/api/contributions/tenant/'+m.tenant_id+'/progress'),
        api('/api/tenants/'+m.tenant_id+'/schedule')
      ]);
      state.schedule=schedule;
      const circleMarkup='<div class="detail-grid">'+card('Circle status',status(m.tenant_status),'Sequence #'+m.tenant_sequence)+card('Your position',m.position,'of '+m.max_co_savers)+card('Contribution',money(m.contribution_amount_pence),m.frequency)+card('Collection progress',progress.collection_progress_percent+'%',progress.received_contributions+' / '+progress.expected_contributions+' received')+'</div>'; $('saver-circle').innerHTML=circleMarkup; if($('saver-circle-detail'))$('saver-circle-detail').innerHTML=circleMarkup;
      $('period-select').innerHTML=schedule.filter(x=>x.status==='open').map(x=>'<option value="'+esc(x.id)+'">'+x.period_number+' · due '+date(x.due_at)+'</option>').join('');
      $('contribution-amount').value=(Number(m.contribution_amount_pence)/100).toFixed(2);
      $('contribution-form').hidden=!schedule.some(x=>x.status==='open');
      const scheduleMarkup=table(['Period','Due date','Collection','Payout'],schedule.map(s=>row([s.period_number,date(s.due_at),status(s.status),s.payout_status?status(s.payout_status):'—']))); $('schedule-table').innerHTML=scheduleMarkup; if($('schedule-table-detail'))$('schedule-table-detail').innerHTML=scheduleMarkup;
      $('renewal-panel').hidden=m.tenant_status!=='renewal_voting';
      if(m.tenant_status==='renewal_voting'){
        const r=await api('/api/renewals/'+m.tenant_id);
        $('renewal-info').innerHTML='<p>Votes cast: '+r.votes_cast+' of '+r.eligible_members+'</p><p>Your vote: '+esc(r.my_vote||'Not yet voted')+'</p>';
        $('renewal-vote').hidden=!!r.my_vote;
      }
    }
    if(view==='kyc'){
      $('kyc-tenant').innerHTML=state.memberships.map(m=>'<option value="'+esc(m.tenant_id)+'">Circle #'+m.tenant_sequence+' · '+esc(m.configuration_name)+'</option>').join('');
      const records=await api('/api/kyc/me');
      $('saver-kyc-history').innerHTML=table(['Circle','Provider','Reference','Status','Submitted'],records.map(k=>row([esc(k.tenant_sequence||k.tenant_id),esc(k.provider),esc(k.provider_reference),status(k.status),date(k.submitted_at)])));
    }
    if(view==='contributions') {
      $('saver-contributions').innerHTML=table(['Date','Circle','Period','Amount','Status','Reference','Receipt'],state.contributions.map(c=>row([date(c.created_at),esc(c.tenant_id.slice(0,8)),c.period_number,money(c.amount_pence),status(c.status),esc(c.payment_reference||'—'),'<button class="small" data-receipts="contribution" data-id="'+esc(c.id)+'">View receipt</button>'])));
      $('receipt-record').innerHTML='<option value="">Select financial record</option>'+state.contributions.map(c=>'<option value="contribution:'+esc(c.id)+'">Contribution · '+date(c.created_at)+' · '+money(c.amount_pence)+'</option>').join('')+state.payouts.filter(p=>p.payout_id).map(p=>'<option value="payout:'+esc(p.payout_id)+'">Payout · position '+p.collection_position+' · '+money(p.net_payout_pence)+'</option>').join('');
    }
    if(view==='ledger') $('saver-ledger').innerHTML=table(['Date','Type','Amount','Reference','Status'],state.ledger.map(x=>row([date(x.occurred_at),esc(x.transaction_type),money(x.amount_pence),esc(x.external_reference||x.reference_id||'—'),status(x.status)])));
    if(view==='payouts') $('saver-payouts').innerHTML=table(['Date','Position','Gross','TVC','Fee','Net','Status','Receipt'],state.payouts.map(x=>row([date(x.created_at),x.collection_position,money(x.gross_pool_pence),money(x.tvc_adjustment_pence),money(x.platform_fee_pence),money(x.net_payout_pence),status(x.status),x.payout_id?'<button class="small" data-receipts="payout" data-id="'+esc(x.payout_id)+'">View receipt</button>':'—'])));
  }
  $('saver-kyc-form')?.addEventListener('submit',async e=>{
    e.preventDefault();try{await api('/api/kyc',{method:'POST',body:{tenantId:$('kyc-tenant').value,provider:'manual',providerReference:$('kyc-reference').value.trim()}});toast('KYC submitted for review');$('kyc-reference').value='';await loadSaverView('kyc');}catch(x){toast(x.message,true);}
  });
  $('contribution-form')?.addEventListener('submit',async e=>{
    e.preventDefault();const m=state.memberships.find(x=>x.tenant_id===state.selectedTenant);const periodId=$('period-select').value;if(!m||!periodId)return;
    try{await api('/api/contributions',{method:'POST',body:{tenantId:m.tenant_id,periodId,amountPence:Number(m.contribution_amount_pence),idempotencyKey:crypto.randomUUID()}});toast('Contribution recorded as pending. Your branch admin will reconcile it.');state.contributions=await api('/api/saver/contributions');await loadSaverView('overview');}catch(x){toast(x.message,true);}
  });
  $('renewal-vote')?.addEventListener('click',async e=>{
    const b=e.target.closest('[data-vote]');if(!b)return;const m=state.memberships.find(x=>x.tenant_id===state.selectedTenant);if(!m)return;
    const vote=b.dataset.vote;if(!confirm(vote==='continue'?'Continue this circle with the same configuration and members?':'End this circle after its completed cycle?'))return;
    try{const r=await api('/api/renewals/'+m.tenant_id+'/vote',{method:'POST',body:{vote}});toast(r.status==='renewed'?'Circle renewed.':'Your vote has been recorded.');await initSaver();await loadSaverView('overview');}catch(x){toast(x.message,true);}
  });

  // Super Admin
  async function initSuper(){}
  async function loadSuperView(view){
    if(view==='overview'||view==='analytics'){
      const d=await api('/api/super-admin/analytics');
      $('platform-metrics').innerHTML=[
        card('Branches',d.branches.total,d.branches.active+' active'),
        card('Members',d.members.total,d.members.registered+' registered'),
        card('Contributions received',d.contributions.received,money(d.contributions.received_pence)),
        card('Net payouts paid',d.payouts.paid,money(d.payouts.net_paid_pence)),
        card('Platform fees collected',money(d.platformFees.collected_fee_pence),'Paid payouts')
      ].join(''); if($('platform-metrics-analytics'))$('platform-metrics-analytics').innerHTML=$('platform-metrics').innerHTML;
      const tenantStatusMarkup=table(['Tenant status','Groups'],d.tenantsByStatus.map(x=>row([esc(x.status),x.count]))); $('tenant-statuses').innerHTML=tenantStatusMarkup; if($('tenant-statuses-analytics'))$('tenant-statuses-analytics').innerHTML=tenantStatusMarkup;
    }
    if(view==='branches'){const d=await api('/api/super-admin/branches?limit=100');$('super-branches').innerHTML=table(['Branch','Slug','Status','Configurations','Groups','Registered members','Decision'],d.map(b=>row([esc(b.name),esc(b.slug),status(b.status),b.configuration_count,b.tenant_count,b.registered_members,b.status==='pending'?'<button class="small" data-branch-status="active" data-branch="'+esc(b.id)+'">Approve</button> <button class="small danger" data-branch-status="rejected" data-branch="'+esc(b.id)+'">Reject</button>':b.status==='active'?'<button class="small danger" data-branch-status="suspended" data-branch="'+esc(b.id)+'">Suspend</button>':'<button class="small" data-branch-status="active" data-branch="'+esc(b.id)+'">Reactivate</button>'])));}
    if(view==='tenants'){const d=await api('/api/super-admin/tenants?limit=100');$('super-tenants').innerHTML=table(['Branch','Circle','Status','Members','Activated','Ends'],d.map(t=>row([esc(t.branch_name),esc(t.configuration_name)+' #'+t.tenant_sequence,status(t.status),t.occupied_positions+'/'+t.capacity,date(t.activated_at),date(t.schedule_end_at)])));}
    if(view==='maintenance'){
      const [p,h]=await Promise.all([api('/api/platform-settings/maintenance-fee'),api('/api/platform-settings/maintenance-fee/history')]);
      $('fee-current').textContent=(Number(p.maintenance_fee_bps)/100).toFixed(2)+'%';
      $('fee-bps').value=p.maintenance_fee_bps;
      $('fee-history').innerHTML=table(['Previous','New','Reason','Changed'],h.map(x=>row([(x.previous_fee_bps/100).toFixed(2)+'%',(x.new_fee_bps/100).toFixed(2)+'%',esc(x.reason),date(x.changed_at)])));
    }
  }
  $('add-branch-admin')?.addEventListener('submit',async e=>{
    e.preventDefault();try{await api('/api/branches/'+state.branch.id+'/admins',{method:'POST',body:{phone:$('new-admin-phone').value.trim()}});toast('Branch administrator added');$('new-admin-phone').value='';await loadBranchView('branch-settings');}catch(x){toast(x.message,true);}
  });
  $('branch-settings-form')?.addEventListener('submit',async e=>{
    e.preventDefault();try{await api('/api/branches/'+state.branch.id+'/settings',{method:'PATCH',body:{name:$('branch-setting-name').value.trim(),contactEmail:$('branch-setting-email').value.trim()||null,contactPhone:$('branch-setting-phone').value.trim()||null,description:$('branch-setting-description').value.trim()||null}});toast('Community settings saved');await initBranch();await loadBranchView('branch-settings');}catch(x){toast(x.message,true);}
  });
  $('profile-form')?.addEventListener('submit',async e=>{
    e.preventDefault();try{state.user=await api('/api/users/me',{method:'PATCH',body:{fullName:$('profile-name').value.trim(),email:$('profile-email').value.trim()||null}});toast('Profile updated');if($('account-name'))$('account-name').textContent=state.user.fullName;}catch(x){toast(x.message,true);}
  });
  $('receipt-upload-form')?.addEventListener('submit',async e=>{
    e.preventDefault();
    const selected=$('receipt-record').value,file=$('receipt-file').files[0];
    if(!selected||!file)return toast('Choose a financial record and receipt file',true);
    const parts=selected.split(':');const form=new FormData();form.append('file',file);form.append(parts[0]==='contribution'?'contributionId':'payoutId',parts[1]);
    try{await api('/api/receipts',{method:'POST',body:form});toast('Receipt uploaded securely');e.target.reset();}catch(x){toast(x.message,true);}
  });
  document.addEventListener('click',async e=>{
    const b=e.target.closest('[data-receipts]');if(!b)return;
    const popup=window.open('about:blank','_blank');if(popup)popup.opener=null;
    try{const key=b.dataset.receipts==='contribution'?'contributionId':'payoutId';const list=await api('/api/receipts?'+key+'='+encodeURIComponent(b.dataset.id));if(!list.length){if(popup)popup.close();return toast('No receipt has been uploaded yet',true);}const result=await api('/api/receipts/'+list[0].id);if(popup)popup.location=result.downloadUrl;else toast('Allow pop-ups to view the receipt',true);}catch(x){if(popup)popup.close();toast(x.message,true);}
  });
  document.addEventListener('click',e=>{
    if(role!=='SUPER_ADMIN')return;
    const b=e.target.closest('[data-branch-status]');if(!b)return;
    const reason=prompt('Record the reason for this branch decision:');if(!reason||reason.trim().length<5)return;
    api('/api/super-admin/branches/'+b.dataset.branch+'/status',{method:'PATCH',body:{status:b.dataset.branchStatus,reason:reason.trim()}}).then(()=>{toast('Branch status updated');loadSuperView('branches');}).catch(x=>toast(x.message,true));
  });
  $('fee-form')?.addEventListener('submit',async e=>{
    e.preventDefault();try{await api('/api/platform-settings/maintenance-fee',{method:'PATCH',body:{maintenanceFeeBps:Number($('fee-bps').value),reason:$('fee-reason').value.trim()}});toast('Platform maintenance fee policy updated');e.target.reset();await loadSuperView('maintenance');}catch(x){toast(x.message,true);}
  });
  document.addEventListener('DOMContentLoaded',()=>boot().catch(e=>toast(e.message,true)));
})();