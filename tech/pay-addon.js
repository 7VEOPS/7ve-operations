/* 7VE Tech Portal add-on: base pay card + "higher pay available" notices.
   Loaded by tech/index.html after the main script. Read-only. Shows no dollar amount for higher pay. */
(function(){
  var BASE={gen:33, skl:40};           // 7VE pay card: General Stagehand / AV Tech, per hour
  var AV=/(skilled|av tech|stream|ptz|camera|video|audio|lighting|\ba1\b|\ba2\b|\bv1\b|\bv2\b|\bl1\b|\bl2\b|crew chief|technical lead|specialist|designer|director)/i;
  var cache=null, loading=false;

  function money(n){ return '$'+Number(n).toFixed(0)+'/hr'; }
  function esc(s){ return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];}); }

  async function load(){
    if(cache) return cache;
    if(loading) return null;
    loading=true;
    try{
      var sb=await getSupabaseClient();
      var email=(typeof currentProfile!=='undefined' && currentProfile && currentProfile.email) || '';
      if(!email){ var u=await sb.auth.getUser(); email=(u&&u.data&&u.data.user&&u.data.user.email)||''; }
      if(!email) throw new Error('no email');
      var sp=await sb.from('staff_people').select('id,title,skills,lead_skill,secondary_skills').ilike('email',email).limit(1);
      var me=(sp.data&&sp.data[0])||null;
      var kind='gen';
      if(me){
        var blob=[me.title,me.lead_skill,[].concat(me.skills||[]).join(' '),[].concat(me.secondary_skills||[]).join(' ')].join(' ');
        if(AV.test(blob)) kind='skl';
      }
      var base=BASE[kind];
      var notices=[];
      if(me){
        var cs=await sb.from('crew_schedules').select('id,event_name,data').order('created_at',{ascending:false}).limit(60);
        (cs.data||[]).forEach(function(r){
          var d=r.data||{};
          if(d.cancelled&&d.cancelled.on) return;
          var sp2=parseFloat(d.showPay)||0;
          if(!(sp2>base)) return;
          var mine=false;
          Object.keys(d.assign||{}).forEach(function(k){ (d.assign[k]||[]).forEach(function(s){ if(String(s.tech)===String(me.id)) mine=true; }); });
          if(mine) notices.push(r.event_name||'Upcoming show');
        });
      }
      cache={base:base, label:kind==='skl'?'AV Tech':'General Stagehand', notices:notices};
    }catch(e){ cache={error:true}; }
    loading=false;
    return cache;
  }

  function cardHtml(c){
    if(!c||c.error) return '';
    var h='<div id="pay-addon" class="card" style="margin:0 0 16px;">'
      +'<div style="font-family:var(--mono);font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--dim);margin-bottom:6px;">Your base pay</div>'
      +'<div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;"><span style="font-family:var(--display);font-size:34px;font-weight:700;color:var(--white);">'+money(c.base)+'</span><span style="color:var(--dim);font-size:13px;">'+esc(c.label)+' rate</span></div>'
      +'<div style="color:var(--dim);font-size:12px;margin-top:6px;line-height:1.5;">Base pay per hour. Some shows pay more when the budget allows.</div>';
    c.notices.forEach(function(n){
      h+='<div style="display:flex;gap:10px;align-items:flex-start;margin-top:12px;padding:10px 12px;border:1px solid #5a4210;background:rgba(232,163,61,.10);border-radius:8px;">'
        +'<span class="led led-amber led-pulse" style="margin-top:5px;"></span>'
        +'<div style="font-size:13px;line-height:1.45;"><b>Higher pay available</b><br><span style="color:var(--dim);">'+esc(n)+'. Your rate for this show is above base. 7VE will confirm it with you.</span></div></div>';
    });
    return h+'</div>';
  }

  async function paint(){
    if(typeof activeTab==='undefined' || (activeTab!=='finance' && activeTab!=='schedule')) return;
    var mc=document.getElementById('main-content'); if(!mc) return;
    var c=await load(); if(!c) return;
    if(typeof activeTab==='undefined' || (activeTab!=='finance' && activeTab!=='schedule')) return;
    var old=document.getElementById('pay-addon'); if(old) old.remove();
    var html=cardHtml(c); if(!html) return;
    var anchor=mc.querySelector('.section-head');
    if(anchor) anchor.insertAdjacentHTML('afterend',html); else mc.insertAdjacentHTML('afterbegin',html);
  }


  /* ---- Pay tracker: pending / paid shows with the calculation, from tp_my_pay() ---- */
  function usd(n){ return '$'+Number(n||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}); }
  function fdate(s){ try{ return new Date(s).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}); }catch(e){ return ''; } }
  function trackerHtml(d){
    if(!d||d.error) return '';
    var shows=d.shows||[], clock=d.clock||[];
    if(!shows.length && !clock.length) return '';
    var paidTotal=0; shows.forEach(function(s){ if(s.paid&&s.detail) paidTotal+=Number(s.detail.total)||0; });
    var h='<div id="pay-tracker" class="card" style="margin:0 0 16px;">'
      +'<div style="font-family:var(--mono);font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--dim);margin-bottom:8px;">Your pay tracker</div>';
    if(paidTotal>0) h+='<div style="margin-bottom:10px;font-size:13px;color:var(--dim);">Paid to you so far: <b style="color:var(--white);font-size:18px;">'+usd(paidTotal)+'</b></div>';
    shows.forEach(function(s){
      var days=(s.days||[]).join(', ');
      var chip=s.paid?'<span style="font-size:11px;font-weight:700;padding:2px 8px;border-radius:10px;background:rgba(34,197,94,.15);color:#22c55e;">PAID</span>'
                     :'<span style="font-size:11px;font-weight:700;padding:2px 8px;border-radius:10px;background:rgba(232,163,61,.15);color:#e8a33d;">PENDING</span>';
      var det=s.detail;
      var body='';
      if(s.paid&&det){
        body+='<div style="font-size:12px;color:var(--dim);margin:8px 0 6px;">'+esc(det.method||'Direct deposit')+' · '+esc(fdate(det.paid_on))+'</div>';
        body+='<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:12px;"><thead><tr style="color:var(--dim);text-align:left;"><th style="padding:4px 6px 4px 0;">Day</th><th style="padding:4px 6px;">Hours</th><th style="padding:4px 6px;">Rate</th><th style="padding:4px 6px;">How it was counted</th><th style="padding:4px 0 4px 6px;text-align:right;">Pay</th></tr></thead><tbody>';
        (det.lines||[]).forEach(function(l){
          var how=l.mini?'5-hour minimum':(l.reg!=null?(l.reg+' reg'+(l.ot?' + '+l.ot+' OT (1.5x)':'')+(l.dt?' + '+l.dt+' DT (2x)':'')):(l.hrs+' hrs'));
          body+='<tr style="border-top:1px solid var(--line,#2a2f38);"><td style="padding:5px 6px 5px 0;">'+esc(l.day)+(l.pos?'<div style="color:var(--dim);">'+esc(l.pos)+'</div>':'')+'</td><td style="padding:5px 6px;">'+(Number(l.hrs)||0)+'</td><td style="padding:5px 6px;">'+usd(l.rate)+'/hr</td><td style="padding:5px 6px;">'+esc(how)+'</td><td style="padding:5px 0 5px 6px;text-align:right;">'+usd(l.pay)+'</td></tr>';
        });
        body+='</tbody></table></div>';
        body+='<div style="display:flex;justify-content:space-between;margin-top:8px;padding-top:8px;border-top:1px solid var(--line,#2a2f38);font-weight:700;"><span>Deposited</span><span>'+usd(det.total)+'</span></div>';
      } else {
        body+='<div style="font-size:12px;color:var(--dim);margin-top:8px;">Not paid yet. The amount and calculation show here once 7VE sends your direct deposit.</div>';
      }
      h+='<details style="border-top:1px solid var(--line,#2a2f38);padding:10px 0;"><summary style="cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:8px;list-style:none;"><span><b>'+esc(s.event||'Show')+'</b>'+(days?'<div style="font-size:12px;color:var(--dim);">'+esc(days)+'</div>':'')+'</span>'+(s.paid&&det?'<span style="font-weight:700;">'+usd(det.total)+' '+chip+'</span>':chip)+'</summary>'+body+'</details>';
    });
    if(clock.length){
      h+='<div style="font-family:var(--mono);font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--dim);margin:14px 0 6px;">Recent clocked hours</div>';
      clock.slice(0,6).forEach(function(c){ h+='<div style="display:flex;justify-content:space-between;font-size:12px;padding:3px 0;"><span style="color:var(--dim);">'+esc(fdate(c.in))+'</span><span>'+(Number(c.hours)||0).toFixed(2)+' hrs</span></div>'; });
    }
    return h+'</div>';
  }
  async function paintTracker(){
    if(typeof activeTab==='undefined' || activeTab!=='finance') return;
    var mc=document.getElementById('main-content'); if(!mc) return;
    try{
      var sb=await getSupabaseClient(); var r=await sb.rpc('tp_my_pay'); if(r.error) return;
      if(typeof activeTab==='undefined' || activeTab!=='finance') return;
      var old=document.getElementById('pay-tracker'); if(old) old.remove();
      var html=trackerHtml(r.data); if(!html) return;
      var base=document.getElementById('pay-addon'); var anchor=mc.querySelector('.section-head');
      if(base) base.insertAdjacentHTML('afterend',html); else if(anchor) anchor.insertAdjacentHTML('afterend',html); else mc.insertAdjacentHTML('afterbegin',html);
    }catch(e){}
  }
  window.__payTrackerHtml=trackerHtml;

  var orig=window.renderContent;
  if(typeof orig==='function'){
    window.renderContent=function(){
      var r=orig.apply(this,arguments);
      try{ paint().then(paintTracker); }catch(e){}
      return r;
    };
  }
  window.__payAddonPaint=paint;
})();
