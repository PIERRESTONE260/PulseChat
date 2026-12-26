/* PULSE SPACE — outils d'action propres à PulseChat.
 * MVP personnel : données locales, séparées par compte et conversation.
 * La synchronisation collaborative nécessite une future couche Supabase/RLS.
 */
const PulseSpace = {
  activeId:null, userId:null, tab:'tasks',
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
      if(action)this.handleAction(action.dataset.spaceAction,action.dataset.id);
    });
    panel?.addEventListener('submit',e=>{if(e.target.id==='pulse-space-form'){e.preventDefault();this.addItem();}});
    document.addEventListener('keydown',e=>{if(e.key==='Escape')this.close();});
  },
  key(){return this.KEY+':'+(this.userId||window.AppController?.currentUser?.id||'local');},
  all(){try{return JSON.parse(localStorage.getItem(this.key())||'{}')||{};}catch(_){return{};}},
  data(){const all=this.all();return all[this.activeId]||{tasks:[],decisions:[],notes:[],files:[],activity:[]};},
  save(data){const all=this.all();all[this.activeId]=data;try{localStorage.setItem(this.key(),JSON.stringify(all));}catch(e){alert('Stockage local indisponible.');}},
  setConversation(id){this.activeId=id||null;this.close();},
  open(){if(!this.activeId)return;document.getElementById('pulse-space-panel')?.classList.remove('hidden');document.getElementById('messages-container')?.classList.add('hidden');document.getElementById('chat-search-bar')?.classList.add('hidden');this.render();},
  close(){document.getElementById('pulse-space-panel')?.classList.add('hidden');document.getElementById('messages-container')?.classList.remove('hidden');},
  esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));},
  render(){
    const root=document.getElementById('pulse-space-content');if(!root)return;
    document.querySelectorAll('[data-space-tab]').forEach(b=>b.classList.toggle('active',b.dataset.spaceTab===this.tab));
    const d=this.data();
    const config={
      tasks:{title:'Actions à suivre',hint:'Transforme une idée en action concrète.',placeholder:'Ex. Préparer la présentation',field:'task'},
      decisions:{title:'Décisions',hint:'Garde une trace des choix importants.',placeholder:'Ex. Valider le nouveau logo',field:'decision'},
      notes:{title:'Notes de discussion',hint:'Conserve les informations utiles.',placeholder:'Écrire une note…',field:'note'}
    };
    if(config[this.tab]){
      const c=config[this.tab],items=d[this.tab]||[];
      root.innerHTML=`<div class="pulse-space-section-title"><h3>${c.title}</h3><p>${c.hint}</p></div><form id="pulse-space-form" class="pulse-space-form"><input name="content" maxlength="500" required placeholder="${c.placeholder}"><button class="btn-primary" type="submit">Ajouter</button></form><div class="pulse-space-items">${items.length?items.map(x=>`<article class="pulse-space-item ${x.done?'done':''}"><span>${this.esc(x.text)}</span><div><button type="button" data-space-action="toggle" data-id="${x.id}" title="Changer le statut">${x.done?'↶':'✓'}</button><button type="button" data-space-action="delete" data-id="${x.id}" title="Supprimer">×</button></div></article>`).join(''):'<p class="pulse-space-empty">Rien ici pour le moment. Ajoute le premier élément.</p>'}</div>`;
      return;
    }
    if(this.tab==='files'){
      const msgs=window.MessagesModule?.messages||[];
      const media=msgs.filter(m=>m.media_url||m.file_url||m.attachment_url||['image','video','file','audio'].includes(m.type));
      root.innerHTML=`<div class="pulse-space-section-title"><h3>Fichiers partagés</h3><p>Raccourci vers les médias déjà chargés dans cette conversation.</p></div>${media.length?media.map(m=>`<article class="pulse-space-item"><span>${this.esc(m.file_name||m.content||m.type||'Média partagé')}</span><small>${m.created_at?new Date(m.created_at).toLocaleDateString('fr-FR'):''}</small></article>`).join(''):'<p class="pulse-space-empty">Aucun fichier détecté dans les messages actuellement chargés.</p>'}`;
      return;
    }
    const activity=[...(d.activity||[])].reverse();
    root.innerHTML=`<div class="pulse-space-section-title"><h3>Activité de l'espace</h3><p>Historique de tes actions PULSE SPACE sur cet appareil.</p></div>${activity.length?activity.map(a=>`<article class="pulse-space-item"><span>${this.esc(a.text)}</span><small>${new Date(a.at).toLocaleString('fr-FR')}</small></article>`).join(''):'<p class="pulse-space-empty">Les actions ajoutées ici apparaîtront dans cette chronologie.</p>'}`;
  },
  addItem(){
    const form=document.getElementById('pulse-space-form'),input=form?.elements.content,text=input?.value.trim();if(!text)return;
    const d=this.data(),id=crypto.randomUUID?.()||String(Date.now());
    d[this.tab].push({id,text,done:false,at:new Date().toISOString()});
    d.activity.push({text:(this.tab==='tasks'?'Action ajoutée : ':this.tab==='decisions'?'Décision notée : ':'Note ajoutée : ')+text,at:new Date().toISOString()});
    this.save(d);this.render();
  },
  handleAction(action,id){
    const d=this.data();
    if(action==='toggle'){const item=d[this.tab]?.find(x=>x.id===id);if(item)item.done=!item.done;}
    if(action==='delete'){d[this.tab]=d[this.tab].filter(x=>x.id!==id);}
    d.activity.push({text:action==='delete'?'Élément supprimé.':'Statut d’un élément modifié.',at:new Date().toISOString()});
    this.save(d);this.render();
  }
};
window.PulseSpace=PulseSpace;
document.addEventListener('DOMContentLoaded',()=>PulseSpace.init());
window.addEventListener('load',()=>PulseSpace.init());
