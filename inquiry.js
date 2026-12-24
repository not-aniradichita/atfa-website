// Shared inquiry handling for aniradichita.com.
// Replaces the old "open the visitor's email app" behaviour (mailto:) of the contact form
// and the "Request a Quote" pop-ups with real submissions saved in the database.
// Every submission also triggers an instant email alert to the office (server-side).
// Load this AFTER each page's inline script so it overrides submitQuote / sendContact.
(function(){
const SUPA_URL='https://qgxgvyoosvbwmnnxggqz.supabase.co';
const SUPA_ANON='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFneGd2eW9vc3Zid21ubnhnZ3F6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg5OTQyMDMsImV4cCI6MjA5NDU3MDIwM30.BhMlgHFMaBTldzmGSP-DiJdR-2s4v-7TSR2eU4-fDaA';

async function rpc(fn,args){
  const ctl=new AbortController(); const t=setTimeout(()=>ctl.abort(),20000);
  try{
    const res=await fetch(SUPA_URL+'/rest/v1/rpc/'+fn,{
      method:'POST',
      headers:{'apikey':SUPA_ANON,'Authorization':'Bearer '+SUPA_ANON,'Content-Type':'application/json'},
      body:JSON.stringify(args||{}),
      signal:ctl.signal
    });
    if(!res.ok) throw new Error('rpc '+fn+' '+res.status);
    return await res.json();
  } finally { clearTimeout(t); }
}

function failText(out){
  const e=out&&out.error;
  if(e==='rate_limited') return 'You\'ve sent several messages in a short time. Please wait a little while and try again, or email office@aniradichita.com.';
  if(e==='invalid_email') return 'Please enter a valid email address.';
  if(e==='missing_details') return 'Please fill in all the required fields.';
  if(e==='too_long') return 'Your message is too long. Please shorten it a little.';
  return 'We couldn\'t send your message just now. Please try again, or email office@aniradichita.com.';
}

// Hidden field that real visitors never see or fill; bots usually do.
const HONEYPOT=(name)=>'<div style="position:absolute;left:-9999px;top:auto;width:1px;height:1px;overflow:hidden" aria-hidden="true"><label>Website<input name="'+name+'" tabindex="-1" autocomplete="off"></label></div>';

// ── Quote pop-ups ──
if(typeof window.openQuote==='function'){
  const origOpen=window.openQuote;
  window.openQuote=function(){
    origOpen.apply(this,arguments);
    const f=document.getElementById('quoteForm');
    if(f&&!f.querySelector('[name=_website]')) f.insertAdjacentHTML('beforeend',HONEYPOT('_website'));
  };
}
window.submitQuote=async function(ev,svc,sub){
  ev.preventDefault();
  const form=ev.target;
  const data=new FormData(form);
  const btn=form.querySelector('button[type=submit]');
  const label=btn?btn.textContent:'';
  const details={};
  data.forEach((v,k)=>{
    if(k.startsWith('q_')){ details[k.replace(/^q_\d+_/,'')]=String(v||'').trim(); }
  });
  if(btn){btn.disabled=true; btn.textContent='Sending...';}
  try{
    const out=await rpc('submit_quote_request',{
      p_service:svc, p_vertical:sub||'',
      p_name:String(data.get('_name')||'').trim(),
      p_email:String(data.get('_email')||'').trim(),
      p_phone:String(data.get('_phone')||'').trim(),
      p_details:details,
      p_website:String(data.get('_website')||'')
    });
    if(out&&out.ok){
      alert('✅ Thank you! Your quote request for '+svc+' has been sent to our team.\n\nWe\'ll get back to you shortly.\n\nHum Aap ke PAaaS Hai! 🎭');
      if(typeof window.closeModal==='function') window.closeModal();
    }else{
      alert('⚠️ '+failText(out));
    }
  }catch(e){
    alert('⚠️ We couldn\'t reach our server. Please check your connection and try again, or email office@aniradichita.com.');
  }finally{
    if(btn){btn.disabled=false; btn.textContent=label;}
  }
  return false;
};

// ── Contact form (contact.html) ──
(function addContactHoneypot(){
  const msg=document.getElementById('ct_message');
  if(msg&&!document.getElementById('ct_website')){
    const wrap=document.createElement('div');
    wrap.innerHTML=HONEYPOT('ct_website').replace('name="ct_website"','id="ct_website" name="ct_website"');
    msg.parentNode.appendChild(wrap.firstChild);
  }
})();
window.sendContact=async function(){
  const val=(id)=>{const el=document.getElementById(id); return el?el.value.trim():'';};
  const name=val('ct_name'), email=val('ct_email'), message=val('ct_message');
  if(!name||!email||!message){alert('Please fill in your name, email and message.');return;}
  if(!/^\S+@\S+\.\S+$/.test(email)){alert('Please enter a valid email address.');return;}
  const btn=document.querySelector('[onclick="sendContact()"]');
  const label=btn?btn.textContent:'';
  if(btn){btn.disabled=true; btn.textContent='Sending...';}
  try{
    const out=await rpc('submit_contact_inquiry',{
      p_name:name, p_email:email, p_phone:val('ct_phone'), p_company:val('ct_company'),
      p_service:val('ct_service'), p_message:message, p_website:val('ct_website')
    });
    if(out&&out.ok){
      ['ct_name','ct_email','ct_phone','ct_company','ct_message'].forEach(id=>{const el=document.getElementById(id); if(el) el.value='';});
      alert('✅ Thank you! Your message has been sent to our team.\nWe\'ll get back to you soon.\n\nHum Aap ke PAaaS Hai! 🎭');
    }else{
      alert('⚠️ '+failText(out));
    }
  }catch(e){
    alert('⚠️ We couldn\'t reach our server. Please check your connection and try again, or email office@aniradichita.com.');
  }finally{
    if(btn){btn.disabled=false; btn.textContent=label;}
  }
};
})();
