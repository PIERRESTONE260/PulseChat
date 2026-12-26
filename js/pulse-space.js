/* PULSE SPACE — collaboration temps réel par groupe */
const PulseSpace = {
  activeId:null, userId:null, tab:'tasks', channel:null, isGroup:false,
  KEY:'pulsechat_pulse_space_v1',
  init(){
    this.userId=window.AppController?.currentUser?.id||window.MessagesModule?.currentUserId||null;
    document.getElementById('btn-pulse-space')?.addEventListener('click',()=>this.open());
    document.getElementById('btn-close-pulse-space')?.addEventListener('click',()=>this.close());
    const panel=document.getElementById('pulse-space-panel');
    panel?.addEventListener('click',e=>{
      const tab=e.target.closest('[data-space-tab]');
      if(tab){this.tab=tab.dataset.spaceTab;this.render();return;}
      const action=e.target.closest('[data-space-action]');
      if(action)this.handleAction(action.dataset.spaceAction,action.dataset.id,action.dataset.option);
    });
    panel?.addEventListener('submit',e=>{
      if(e.target.id==='pulse-space-form'){e.preventDefault();this.addItem();}
    });
    document.addEventListener('keydown',e=>{if(e.key==='Escape')this.close();});
  },
  key(){return this.KEY+':'+(this.userId||window.AppController?.currentUser?.id||'local');},
  all(){try{return JSON.parse(localStorage.getItem(this.key())||'{}')||{};}catch(_){return{};}},
  localData(){const all=this.all();return all[this.activeId]||{tasks:[],decisions:[],notes:[],files:[],activity:[]};},
  saveLocal(data){const all=this.all();all[this.activeId]=data;try{localStorage.setItem(this.key(),JSON.stringify(all));}catch(_){ }},
  async setConversation(id){
    this.activeId=id||null;this.userId=window.AppController?.currentUser?.id||window.MessagesModule?.currentUserId||this.userId;
    this.close();this.isGroup=false;this.rows={tasks:[],polls:[],notes:[],options:[],votes:[]};
    if(this.channel){await supabaseClient.removeChannel(this.channel);this.channel=null;}
    if(!id)return;
    const {data:conv}=await supabaseClient.from('conversations').select('is_group').eq('id',id).maybeSingle();
    this.isGroup=Boolean(conv?.is_group);
    if(this.isGroup) await this.loadShared();
  },
  async loadShared(){
    const id=this.activeId;
    const [tasks,polls,notes]=await Promise.all([
      supabaseClient.from('group_tasks').select('*').eq('conversation_id',id).order('created_at',{ascending:true}),
      supabaseClient.from('group_polls').select('*').eq('conversation_id',id).order('created_at',{ascending:false}),
      supabaseClient.from('pulse_space_notes').select('*').eq('conversation_id',id).order('created_at',{ascending:true})
    ]);
    const error=tasks.error||polls.error||notes.error;
    if(error){console.warn('PULSE SPACE:',error);this.loadError=error.message;return;}
    const pollIds=(polls.data||[]).map(p=>p.id);
    let options=[],votes=[];
    if(pollIds.length){
      const [o,v]=await Promise.all([
        supabaseClient.from('group_poll_options').select('*').in('poll_id',pollIds).order('position'),
        supabaseClient.from('group_poll_votes').select('*').in('poll_id',pollIds)
      ]);
      if(o.error||v.error){this.loadError=(o.error||v.error).message;return;}
      options=o.data||[];votes=v.data||[];
    }
    this.rows={tasks:tasks.data||[],polls:polls.data||[],notes:notes.data||[],options,votes};
    this.loadError=null;
    this.subscribe();
  },
  subscribe(){
    if(this.channel)supabaseClient.removeChannel(this.channel);
    const id=this.activeId;
    this.channel=supabaseClient.channel('pulse-space-'+id)
      .on('postgres_changes',{event:'*',schema:'public',table:'group_tasks',filter:'conversation_id=eq.'+id},()=>this.refresh())
      .on('postgres_changes',{event:'*',schema:'public',table:'group_polls',filter:'conversation_id=eq.'+id},()=>this.refresh())
      .on('postgres_changes',{event:'*',schema:'public',table:'pulse_space_notes',filter:'conversation_id=eq.'+id},()=>this.refresh())
      .on('postgres_changes',{event:'*',schema:'public',table:'group_poll_options'},()=>this.refresh())
      .on('postgres_changes',{event:'*',schema:'public',table:'group_poll_votes'},()=>this.refresh())
      .subscribe(status=>{if(status==='CHANNEL_ERROR'||status==='TIMED_OUT')console.warn('PULSE SPACE realtime:',status);});
  },
  async refresh(){if(this.isGroup&&this.activeId){await this.loadShared();this.render();}},
  open(){
    if(!this.activeId)return;
    document.getElementById('pulse-space-panel')?.classList.remove('hidden');
    document.getElementById('messages-container')?.classList.add('hidden');
    document.getElementById('chat-search-bar')?.classList.add('hidden');
    this.render();
  },
  close(){document.getElementById('pulse-space-panel')?.classList.add('hidden');document.getElementById('messages-container')?.classList.remove('hidden');},
  esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));},
  async render(){
    const root=document.getElementById('pulse-space-content');if(!root)return;
    document.querySelectorAll('[data-space-tab]').forEach(b=>b.classList.toggle('active',b.dataset.spaceTab===this.tab));
    if(this.isGroup && !this.rows){await this.loadShared();}
    const tabs={tasks:'Actions collaboratives',decisions:'Décisions & votes',notes:'Notes partagées',files:'Fichiers',activity:'Activité'};
    const hint=this.isGroup?'Partagé avec les membres du groupe, en temps réel.':'Espace personnel de cette discussion.';
    const form=(placeholder,extra='')=>`<form id="pulse-space-form" class="pulse-space-form"><input name="content" maxlength="500" required placeholder="${placeholder}">${extra}<button class="btn-primary" type="submit">Ajouter</button></form>`;
    if(this.isGroup&&this.loadError){root.innerHTML='<p class="pulse-space-empty">Chargement impossible : '+this.esc(this.loadError)+'</p>';return;}
    if(this.tab==='tasks'){
      const items=this.isGroup?this.rows.tasks:this.localData().tasks;
      root.innerHTML=`<div class="pulse-space-section-title"><h3>${tabs.tasks}</h3><p>${hint}</p></div>${form('Ex. Préparer la présentation')}<div class="pulse-space-items">${items.length?items.map(x=>`<article class="pulse-space-item ${(x.status==='done'||x.done)?'done':''}"><span>${this.esc(x.title||x.text)}<small>${x.assigned_to?' · Assignée à un membre':''}</small></span><div><button data-space-action="toggle" data-id="${x.id}">${(x.status==='done'||x.done)?'↶':'✓'}</button><button data-space-action="delete" data-id="${x.id}">×</button></div></article>`).join(''):'<p class="pulse-space-empty">Aucune action pour le moment.</p>'}</div>`;
    } else if(this.tab==='notes'){
      const items=this.isGroup?this.rows.notes:this.localData().notes;
      root.innerHTML=`<div class="pulse-space-section-title"><h3>${tabs.notes}</h3><p>${hint}</p></div>${form('Écrire une note utile au groupe…')}<div class="pulse-space-items">${items.length?items.map(x=>`<article class="pulse-space-item"><span>${this.esc(x.content||x.text)}</span><small>${new Date(x.created_at||x.at).toLocaleString('fr-FR')}</small><button data-space-action="delete" data-id="${x.id}">×</button></article>`).join(''):'<p class="pulse-space-empty">Aucune note pour le moment.</p>'}</div>`;
    } else if(this.tab==='decisions'){
      const polls=this.isGroup?this.rows.polls:this.localData().decisions;
      root.innerHTML=`<div class="pulse-space-section-title"><h3>${tabs.decisions}</h3><p>${this.isGroup?'Crée une décision et laisse les membres voter.':'Note les décisions de cette discussion.'}</p></div>${this.isGroup?'<form id="pulse-space-form" class="pulse-space-form pulse-space-poll-form"><input name="content" maxlength="240" required placeholder="Question à soumettre au vote"><input name="option1" maxlength="120" required placeholder="Option 1"><input name="option2" maxlength="120" required placeholder="Option 2"><button class="btn-primary" type="submit">Créer le vote</button></form>':form('Décision prise…')}<div class="pulse-space-items">${polls.length?polls.map(p=>{const opts=this.isGroup?this.rows.options.filter(o=>o.poll_id===p.id):[];const mine=this.rows?.votes?.find(v=>v.poll_id===p.id&&v.user_id===this.userId);return `<article class="pulse-space-item"><span><strong>${this.esc(p.question||p.text)}</strong>${opts.map(o=>{const count=this.rows.votes.filter(v=>v.option_id===o.id).length;return `<button class="btn-secondary-sm" data-space-action="vote" data-id="${p.id}" data-option="${o.id}">${this.esc(o.label)} · ${count}${mine?.option_id===o.id?' ✓':''}</button>`;}).join('')}</span></article>`;}).join(''):'<p class="pulse-space-empty">Aucune décision enregistrée.</p>'}</div>`;
    } else if(this.tab==='files'){
      const msgs=window.MessagesModule?.messages||[];
      const media=msgs.filter(m=>m.media_url||m.file_url||m.attachment_url||['image','video','file','audio'].includes(m.type));
      root.innerHTML=`<div class="pulse-space-section-title"><h3>${tabs.files}</h3><p>Raccourci vers les médias chargés dans cette conversation.</p></div>${media.length?media.map(m=>`<article class="pulse-space-item"><span>${this.esc(m.file_name||m.content||m.type||'Média partagé')}</span></article>`).join(''):'<p class="pulse-space-empty">Aucun fichier détecté dans les messages chargés.</p>'}`;
    } else {
      const items=this.isGroup?[]:this.localData().activity;
      root.innerHTML=`<div class="pulse-space-section-title"><h3>${tabs.activity}</h3><p>${hint}</p></div><p class="pulse-space-empty">${this.isGroup?'Les changements collaboratifs apparaissent directement dans les onglets concernés.':'Historique local des actions.'}</p>`;
    }
    const note=document.querySelector('.pulse-space-local-note');
    if(note)note.textContent=this.isGroup?'Espace collaboratif du groupe · synchronisation Supabase en temps réel.':'Espace personnel sur cet appareil · non partagé avec les autres membres.';
  },
  async addItem(){
    const form=document.getElementById('pulse-space-form'),content=form?.elements.content?.value.trim();if(!content)return;
    if(this.isGroup){
      let result;
      if(this.tab==='tasks'){
        result=await supabaseClient.from('group_tasks').insert({conversation_id:this.activeId,title:content,created_by:this.userId});
      } else if(this.tab==='notes'){
        result=await supabaseClient.from('pulse_space_notes').insert({conversation_id:this.activeId,content,created_by:this.userId});
      } else if(this.tab==='decisions'){
        const a=form.elements.option1?.value.trim(),b=form.elements.option2?.value.trim();
        if(!a||!b){alert('Ajoute les deux options du vote.');return;}
        const poll=await supabaseClient.from('group_polls').insert({conversation_id:this.activeId,question:content,created_by:this.userId}).select('id').single();
        if(poll.error){alert(poll.error.message);return;}
        result=await supabaseClient.from('group_poll_options').insert([{poll_id:poll.data.id,label:a,position:0},{poll_id:poll.data.id,label:b,position:1}]);
      }
      if(result?.error){alert('PULSE SPACE : '+result.error.message);return;}
      await this.refresh();return;
    }
    const d=this.localData(),id=crypto.randomUUID?.()||String(Date.now()),at=new Date().toISOString();
    if(this.tab==='tasks')d.tasks.push({id,text:content,done:false,at});
    if(this.tab==='notes')d.notes.push({id,text:content,at});
    if(this.tab==='decisions')d.decisions.push({id,text:content,at});
    d.activity.push({text:content,at});this.saveLocal(d);this.render();
  },
  async handleAction(action,id,option){
    if(this.isGroup){
      let result;
      if(action==='toggle'){const task=this.rows.tasks.find(x=>x.id===id);if(!task)return;result=await supabaseClient.from('group_tasks').update({status:task.status==='done'?'todo':'done'}).eq('id',id);}
      if(action==='delete'&&this.tab==='tasks')result=await supabaseClient.from('group_tasks').delete().eq('id',id);
      if(action==='delete'&&this.tab==='notes')result=await supabaseClient.from('pulse_space_notes').delete().eq('id',id);
      if(action==='vote')result=await supabaseClient.from('group_poll_votes').upsert({poll_id:id,option_id:option,user_id:this.userId},{onConflict:'poll_id,user_id'});
      if(result?.error){alert('PULSE SPACE : '+result.error.message);return;}
      await this.refresh();return;
    }
    const d=this.localData(),list=d[this.tab]||[];
    if(action==='toggle'){const item=list.find(x=>x.id===id);if(item)item.done=!item.done;}
    if(action==='delete')d[this.tab]=list.filter(x=>x.id!==id);
    d.activity.push({text:'Élément modifié.',at:new Date().toISOString()});this.saveLocal(d);this.render();
  }
};
window.PulseSpace=PulseSpace;
document.addEventListener('DOMContentLoaded',()=>PulseSpace.init());
window.addEventListener('load',()=>PulseSpace.init());
