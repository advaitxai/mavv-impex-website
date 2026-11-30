(()=>{
 const panel=document.getElementById('monicaPanel'),trigger=document.getElementById('monicaTrigger'),chat=document.getElementById('bot'),chatFab=document.getElementById('fab');
 if(!panel||!trigger)return;
 const form=document.getElementById('monicaForm'),status=document.getElementById('monicaStatus'),submit=document.getElementById('monicaSubmit'),close=document.getElementById('monicaClose');
 const steps=[...panel.querySelectorAll('.monica-steps span')];let configStarted=false;
 const setState=(state,message)=>{status.dataset.state=state;status.textContent=message;steps.forEach((el,i)=>{el.classList.toggle('active',state==='connecting'?i===0:state==='calling'?i===1:false);el.classList.toggle('done',(state==='calling'&&i===0)||(state==='completed'&&i<3));el.classList.toggle('failed',state==='failed'&&i===2)})};
 const initConfig=async()=>{if(configStarted)return;configStarted=true;try{const r=await fetch('/api/monica/call');const d=await r.json();if(!d.ready){submit.disabled=true;setState('setup','Monica calling is not configured yet.');return}submit.disabled=false;if(status.dataset.state==='setup')setState('idle','')}catch(e){configStarted=false;setState('setup','Could not check call setup. Please try again.')}};
 const open=()=>{if(chat&&chat.classList.contains('on'))chatFab.click();panel.setAttribute('aria-hidden','false');panel.classList.add('on');trigger.setAttribute('aria-expanded','true');setTimeout(()=>document.getElementById('monicaName').focus(),180);initConfig()};
 window.openMonicaCall=open;
 const hide=()=>{panel.classList.remove('on');panel.setAttribute('aria-hidden','true');trigger.setAttribute('aria-expanded','false')};
 trigger.addEventListener('click',()=>panel.classList.contains('on')?hide():open());close.addEventListener('click',hide);if(chatFab)chatFab.addEventListener('click',hide);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&panel.classList.contains('on'))hide()});
 const poll=async id=>{let tries=0;while(tries++<48){await new Promise(r=>setTimeout(r,5000));try{const r=await fetch('/api/monica/call?executionId='+encodeURIComponent(id));if(!r.ok)continue;const d=await r.json();if(d.status==='completed'){setState('completed','Call completed. Thanks for speaking with Monica.');submit.disabled=false;submit.textContent='Request another call';return}if(d.status==='failed'){setState('failed','Call failed. Please try again or contact our trade desk.');submit.disabled=false;submit.textContent='Request a Call';return}}catch(e){}}
  if(status.dataset.state==='calling')setState('calling','Call is in progress. Keep your phone available.');
 };
 form.addEventListener('submit',async e=>{e.preventDefault();if(!form.reportValidity())return;if(submit.disabled)return;submit.disabled=true;submit.textContent='Connecting...';setState('connecting','Connecting Monica to your phone...');
  const data={name:form.elements.name.value.trim(),company:form.elements.company.value.trim(),email:form.elements.email.value.trim(),phone:form.elements.phone.value.trim(),consent:form.elements.consent.checked,website:form.elements.website.value,requestId:crypto.randomUUID()};
  try{const r=await fetch('/api/monica/call',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'We could not start the call. Please try again.');
   if(d.status==='failed'){setState('failed','Call failed. Please try again.');submit.disabled=false;submit.textContent='Request a Call';return}
   if(d.status==='completed'){setState('completed','Call completed. Thanks for speaking with Monica.');submit.disabled=false;submit.textContent='Request another call';return}
   setState('calling','Calling... Please keep your phone available.');submit.textContent='Calling...';if(d.executionId)poll(d.executionId);
  }catch(err){setState('failed',err.message||'Request failed. Please try again.');submit.disabled=false;submit.textContent='Request a Call'}
 });
})();
