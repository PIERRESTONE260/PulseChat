const GroupChatModule = {
 selected:new Map(), timer:null, activeGroup:null, searchRequest:0,
 purposeDefinitions:{
  general:{label:'Discussion générale',question:'Quel est le thème principal de vos échanges ?',placeholder:'Ex. discuter librement, partager des nouvelles…',tools:['Chat et médias','Sondages','Événements']},
  project:{label:'Projet / Collaboration',question:'Quel projet allez-vous réaliser ensemble ?',placeholder:'Décrivez brièvement votre projet…',tools:['Tableau de tâches','Répartition des responsabilités','Calendrier et échéances','Documents du projet','Suivi de progression']},
  study:{label:'Études / Révisions',question:'Quelle matière ou quel domaine allez-vous étudier ?',placeholder:'Ex. mathématiques, informatique, médecine…',tools:['Fiches de révision','Quiz et exercices','Partage de cours','Séances de révision','Objectifs d’étude']},
  friends:{label:'Groupe d’amis',question:'Qu’aimez-vous faire ensemble ?',placeholder:'Ex. discuter, jouer, organiser des sorties…',tools:['Jeux et énigmes','Quiz et défis','Sondages et votes','Organisation de sorties','Album de souvenirs']},
  couple:{label:'Espace privé à deux',question:'Qu’aimeriez-vous construire ou partager ensemble ?',placeholder:'Ex. mieux se connaître, garder des souvenirs, préparer des projets…',tools:['Questions pour mieux se connaître','Défis à deux','Dates importantes','Souvenirs partagés','Objectifs communs']},
  community:{label:'Communauté / Association',question:'Quelle est la mission de votre communauté ?',placeholder:'Décrivez sa mission ou son activité…',tools:['Annonces officielles','Événements','Sondages et votes','Discussions thématiques','Gestion des membres']},
  professional:{label:'Équipe professionnelle',question:'Sur quelle activité votre équipe travaille-t-elle ?',placeholder:'Ex. coordination, service client, communication…',tools:['Réunions et comptes rendus','Tâches d’équipe','Documents de travail','Calendrier partagé','Décisions et annonces']}
 },
 init(){
  document.getElementById('btn-create-group')?.addEventListener('click',()=>this.open());
  document.getElementById('group-member-search')?.addEventListener('input',()=>{clearTimeout(this.timer);this.timer=setTimeout(()=>this.search(),250)});
  document.getElementById('group-title-input')?.addEventListener('input',()=>this.updateCount());
  document.getElementById('group-purpose-select')?.addEventListener('change',()=>this.renderPurposeOptions());
  document.getElementById('group-purpose-settings')?.addEventListener('change',()=>this.renderSettingsPurposeOptions());
  document.getElementById('btn-confirm-create-group')?.addEventListener('click',()=>this.create());
  document.getElementById('btn-group-settings')?.addEventListener('click',()=>this.openSettings());
  document.getElementById('btn-group-toolbox')?.addEventListener('click',()=>this.openToolbox());
  document.getElementById('group-toolbox-close')?.addEventListener('click',()=>document.getElementById('group-toolbox-modal')?.classList.add('hidden'));
  document.getElementById('group-poll-close')?.addEventListener('click',()=>document.getElementById('group-poll-modal')?.classList.add('hidden'));
  document.getElementById('group-poll-add-option')?.addEventListener('click',()=>this.addPollOption());
  document.getElementById('group-poll-create')?.addEventListener('click',()=>this.createPoll());

  document.getElementById('btn-save-group-settings')?.addEventListener('click',()=>this.saveSettings());
  document.getElementById('group-settings-close')?.addEventListener('click',()=>this.closeSettings());
  document.getElementById('group-avatar-file')?.addEventListener('change',e=>{if(e.target.files?.[0])this.uploadGroupAvatar(e.target.files[0])});
  document.getElementById('btn-delete-group')?.addEventListener('click',()=>this.deleteGroup());

 },
 avatar(user){
  const box=document.createElement('span');box.className='group-picker-avatar';
  const name=user.full_name||user.username||'Utilisateur';
  box.textContent=AppUtils.getInitials(name);
  if(user.avatar_url){const img=document.createElement('img');img.src=user.avatar_url;img.alt='';img.onerror=()=>img.remove();box.append(img)}
  return box;
 },
 async open(){
  this.selected.clear();document.getElementById('group-title-input').value='';document.getElementById('group-member-search').value='';
  document.getElementById('group-member-results').innerHTML='<li class="panel-state">Chargement de vos contacts…</li>';
  this.updateCount();this.renderPurposeOptions();document.getElementById('modal-create-group').classList.remove('hidden');await this.loadRecentContacts();
 },
 renderPurposeOptions(){
  const select=document.getElementById('group-purpose-select'),question=document.getElementById('group-purpose-question'),list=document.getElementById('group-tools-list'),description=document.getElementById('group-tools-description');
  if(!select||!question||!list||!description)return;
  const purpose=select.value,definition=this.purposeDefinitions[purpose]||this.purposeDefinitions.general;
  question.innerHTML='';
  const label=document.createElement('label');label.className='group-purpose-question-label';label.htmlFor='group-purpose-answer';label.textContent=definition.question;
  const input=document.createElement('textarea');input.id='group-purpose-answer';input.rows=2;input.maxLength=500;input.placeholder=definition.placeholder;
  question.append(label,input);
  description.textContent='Cochez les outils que vous souhaitez retrouver dans cet espace. Vous pourrez faire évoluer cette sélection plus tard.';
  list.innerHTML='';
  definition.tools.forEach((tool,index)=>{
   const item=document.createElement('label');item.className='group-tool-option';
   const check=document.createElement('input');check.type='checkbox';check.checked=true;check.value=tool;check.dataset.toolId=String(index);
   const text=document.createElement('span');text.textContent=tool;item.append(check,text);list.append(item);
  });
 },
 renderSettingsPurposeOptions(purpose,answer,selectedTools){
  const select=document.getElementById('group-purpose-settings'),host=document.getElementById('group-purpose-settings-tools'),field=document.getElementById('group-purpose-settings-answer');
  if(!select||!host||!field)return;
  const key=purpose||select.value||'general',definition=this.purposeDefinitions[key]||this.purposeDefinitions.general;
  select.value=key;
  if(answer!==undefined)field.value=answer||'';
  const chosen=Array.isArray(selectedTools)?selectedTools:definition.tools;
  host.innerHTML='';
  definition.tools.forEach(tool=>{
   const label=document.createElement('label');label.className='group-tool-option';
   const check=document.createElement('input');check.type='checkbox';check.value=tool;check.checked=chosen.includes(tool);
   const text=document.createElement('span');text.textContent=tool;label.append(check,text);host.append(label);
  });
 },
 updateCount(){
  document.getElementById('group-selected-count').textContent=this.selected.size+' contact(s) sélectionné(s)';
  document.getElementById('btn-confirm-create-group').disabled=!this.selected.size||!document.getElementById('group-title-input').value.trim();
  const host=document.getElementById('group-selected-preview');host.innerHTML='';
  this.selected.forEach(user=>{const chip=document.createElement('button');chip.type='button';chip.className='group-selected-chip';chip.append(this.avatar(user));const label=document.createElement('span');label.textContent=user.full_name||user.username||'Utilisateur';chip.append(label);chip.onclick=()=>{this.selected.delete(user.id);this.updateCount();this.refreshChecks()};host.append(chip)});
 },
 async loadRecentContacts(){
  const list=document.getElementById('group-member-results');
  try{
   const {data:mine,error}=await supabaseClient.from('conversation_members').select('conversation_id').eq('user_id',AppController.currentUser.id);if(error)throw error;
   const ids=(mine||[]).map(x=>x.conversation_id);if(!ids.length)return this.renderUsers([],'Vos contacts récents');
   const {data:directs,error:e2}=await supabaseClient.from('conversations').select('id').in('id',ids).eq('is_group',false);if(e2)throw e2;
   const directIds=(directs||[]).map(x=>x.id);if(!directIds.length)return this.renderUsers([],'Vos contacts récents');
   const {data:rows,error:e3}=await supabaseClient.from('conversation_members').select('profiles:user_id (id,username,full_name,avatar_url,last_seen,is_online)').in('conversation_id',directIds).neq('user_id',AppController.currentUser.id);if(e3)throw e3;
   const unique=new Map();(rows||[]).forEach(r=>{if(r.profiles?.id)unique.set(r.profiles.id,r.profiles)});
   this.renderUsers([...unique.values()],'Contacts avec lesquels vous discutez');
  }catch(err){console.error(err);list.innerHTML='<li class="panel-state">Contacts récents indisponibles. Utilisez la recherche.</li>'}
 },
 async search(){
  const q=document.getElementById('group-member-search').value.trim();
  const request=++this.searchRequest;
  if(!q)return this.loadRecentContacts();
  const list=document.getElementById('group-member-results');list.innerHTML='<li class="panel-state">Recherche…</li>';
  const {data,error}=await supabaseClient.rpc('search_users',{search_query:q});
  // Ignore les réponses anciennes si une recherche plus récente est déjà lancée.
  if(request!==this.searchRequest)return;
  if(error){list.innerHTML='<li class="panel-state">Recherche impossible.</li>';console.error(error);return}
  this.renderUsers((data||[]).filter(u=>u.id!==AppController.currentUser.id),'Résultats de recherche');
 },
 renderUsers(users,heading){
  const list=document.getElementById('group-member-results');list.innerHTML='';
  const h=document.createElement('li');h.className='group-picker-heading';h.textContent=heading;list.append(h);
  if(!users.length){const e=document.createElement('li');e.className='panel-state';e.textContent='Aucun contact trouvé.';list.append(e);return}
  users.forEach(user=>{
   const li=document.createElement('li');li.className='list-item group-member-row';
   const label=document.createElement('label');label.className='group-member-label';
   const check=document.createElement('input');check.type='checkbox';check.dataset.userId=user.id;check.checked=this.selected.has(user.id);
   const identity=document.createElement('span');identity.className='group-picker-identity';identity.append(this.avatar(user));
   const meta=document.createElement('span');meta.className='group-picker-name';
   const name=document.createElement('strong');name.textContent=user.full_name||user.username||'Utilisateur';
   const handle=document.createElement('small');handle.textContent=user.username?'@'+user.username:'';
   meta.append(name,handle);identity.append(meta);
   const presence=document.createElement('small');presence.className='group-picker-presence';presence.textContent=user.is_online?'En ligne':'Hors ligne';
   label.append(check,identity,presence);li.append(label);list.append(li);
   check.addEventListener('change',()=>{if(check.checked)this.selected.set(user.id,user);else this.selected.delete(user.id);this.updateCount()});
  });
 },
 refreshChecks(){document.querySelectorAll('#group-member-results input[type=checkbox][data-user-id]').forEach(c=>{c.checked=this.selected.has(c.dataset.userId)})},
 async create(){
  const title=document.getElementById('group-title-input').value.trim(),button=document.getElementById('btn-confirm-create-group');if(!title||!this.selected.size)return;
  button.disabled=true;button.textContent='Création…';
  try{
   const {data,error}=await supabaseClient.rpc('create_group_conversation',{p_title:title,p_member_ids:[...this.selected.keys()]});if(error)throw error;
   const purpose=document.getElementById('group-purpose-select')?.value||'general';
   const answer=document.getElementById('group-purpose-answer')?.value.trim()||'';
   const enabledTools=[...document.querySelectorAll('#group-tools-list input[type="checkbox"]:checked')].map(input=>input.value);
   document.getElementById('modal-create-group').classList.add('hidden');await ConversationsModule.loadConversations();
   const group=ConversationsModule.conversations.find(c=>c.id===data);
   const groupSettings={...(group?.group_settings||{}),purpose,purpose_answer:answer,enabled_tools:enabledTools,purpose_version:1};
   const {error:profileError}=await supabaseClient.from('conversations').update({group_settings:groupSettings}).eq('id',data);
   if(profileError){console.error('Profil du groupe non enregistré:',profileError);alert('Le groupe a été créé, mais sa personnalisation n’a pas pu être enregistrée. Vous pourrez réessayer dans les paramètres.')}
   await AppController.openConversation(data,{...(group||{}),id:data,is_group:true,full_name:title,group_settings:groupSettings,members:group?.members||[...this.selected.values()]});
  }catch(err){console.error(err);alert('Impossible de créer le groupe : '+(err.message||'erreur Supabase'))}
  finally{button.textContent='Créer le groupe';this.updateCount()}
 },
 async openToolbox(){
  const group=ConversationsModule.conversations.find(c=>c.id===MessagesModule.activeConversationId&&c.is_group);
  if(!group)return;
  const settings=group.group_settings||{},purpose=settings.purpose||'general',definition=this.purposeDefinitions[purpose]||this.purposeDefinitions.general;
  const selected=Array.isArray(settings.enabled_tools)?settings.enabled_tools:definition.tools;
  const title=document.getElementById('group-toolbox-title'),subtitle=document.getElementById('group-toolbox-subtitle'),purposeHost=document.getElementById('group-toolbox-purpose'),host=document.getElementById('group-toolbox-list');
  title.textContent=group.title||'Espace du groupe';subtitle.textContent=definition.label;
  purposeHost.textContent=settings.purpose_answer||'Cet espace est organisé pour '+definition.label.toLocaleLowerCase('fr')+'.';
  host.innerHTML='';
  const pollAction=document.createElement('button');pollAction.type='button';pollAction.className='group-tool-launch group-poll-create-launch';pollAction.textContent='＋ Créer un sondage';pollAction.addEventListener('click',()=>this.openPollComposer());host.append(pollAction);
  await this.renderGroupPolls(group.id);
  if(selected.includes('Tableau de tâches')||selected.includes('Tâches d’équipe')) await this.renderGroupTasks(group);
  const prompts={
   'Tableau de tâches':'📋 Nouvelle tâche à organiser :\n- Titre :\n- Responsable :\n- Échéance :\n- Priorité :',
   'Répartition des responsabilités':'🤝 Répartissons les responsabilités de notre projet :\n- Activité :\n- Responsable :\n- Résultat attendu :',
   'Calendrier et échéances':'📅 Proposons une échéance commune :\n- Activité :\n- Date :\n- Heure :',
   'Fiches de révision':'📚 Préparons une fiche de révision.\nMatière :\nSujet :\nPoints essentiels :',
   'Quiz et exercices':'🧠 Mini-quiz : proposez une question avec 4 choix de réponse et indiquez la bonne réponse à la fin.',
   'Jeux et énigmes':'🎮 Défi du groupe : voici une énigme à résoudre ensemble…',
   'Quiz et défis':'🏆 Défi du jour : chacun propose une question ou un défi amusant et respectueux.',
   'Sondages et votes':'🗳️ Vote du groupe :\nQuestion :\n1.\n2.\n3.\nVotez en répondant avec le numéro choisi.',
   'Organisation de sorties':'📍 Organisons une sortie :\n- Lieu :\n- Date :\n- Heure :\n- Budget estimé :',
   'Questions pour mieux se connaître':'💬 Question à deux : quel rêve aimerais-tu absolument réaliser dans les prochaines années ?',
   'Défis à deux':'❤️ Défi à deux : prenons quelques minutes pour partager chacun un souvenir qui nous fait sourire.',
   'Dates importantes':'🗓️ Une date importante à retenir :\n- Événement :\n- Date :',
   'Annonces officielles':'📢 ANNONCE\nSujet :\nInformation :\nDate d’application :',
   'Événements':'🎯 Événement à organiser :\n- Nom :\n- Date :\n- Lieu :',
   'Réunions et comptes rendus':'📝 Compte rendu de réunion\nDate :\nPoints discutés :\nDécisions :\nActions à suivre :',
   'Tâches d’équipe':'✅ Action à suivre\n- Tâche :\n- Responsable :\n- Échéance :',
   'Documents du projet':'📎 Document à partager :\n- Nom :\n- Objet :',
   'Partage de cours':'📖 Partage de cours :\n- Matière :\n- Chapitre :\n- Ressource :'
  };
  selected.forEach(tool=>{const button=document.createElement('button');button.type='button';button.className='group-tool-launch';button.textContent=tool;button.addEventListener('click',()=>{const input=document.getElementById('message-input');if(!input)return;input.value=prompts[tool]||('💡 '+tool+' : lançons une discussion sur ce sujet.');input.dispatchEvent(new Event('input',{bubbles:true}));input.focus();document.getElementById('group-toolbox-modal').classList.add('hidden')});host.append(button)});
  if(!selected.length){const empty=document.createElement('p');empty.className='panel-state';empty.textContent='Aucun outil n’a été sélectionné. Un administrateur peut modifier la sélection dans les paramètres du groupe.';host.append(empty)}
  document.getElementById('group-toolbox-modal').classList.remove('hidden');
 },
 async renderGroupTasks(group){
  const host=document.getElementById('group-toolbox-list');
  host.querySelector('.group-tasks-section')?.remove();
  const section=document.createElement('section');section.className='group-tasks-section';
  const heading=document.createElement('h4');heading.textContent='📋 Tableau de tâches';section.append(heading);
  const form=document.createElement('div');form.className='group-task-form';
  const title=document.createElement('input');title.type='text';title.maxLength=160;title.placeholder='Titre de la tâche (obligatoire)';
  const description=document.createElement('textarea');description.maxLength=2000;description.rows=2;description.placeholder='Description / résultat attendu';
  const assignee=document.createElement('select');assignee.innerHTML='<option value="">Sans responsable</option>';
  (group.members||[]).forEach(member=>{const option=document.createElement('option');option.value=member.id;option.textContent=member.full_name||member.username||'Membre';assignee.append(option)});
  const due=document.createElement('input');due.type='date';due.setAttribute('aria-label','Date limite');
  const add=document.createElement('button');add.type='button';add.className='btn-primary';add.textContent='Ajouter la tâche';
  add.addEventListener('click',async()=>{
   if(title.value.trim().length<3){alert('Le titre doit contenir au moins 3 caractères.');return}
   add.disabled=true;
   try{
    const payload={conversation_id:group.id,title:title.value.trim(),description:description.value.trim(),assigned_to:assignee.value||null,due_at:due.value?new Date(due.value+'T23:59:59').toISOString():null,created_by:AppController.currentUser.id};
    const {error}=await supabaseClient.from('group_tasks').insert(payload);if(error)throw error;
    title.value='';description.value='';due.value='';await this.renderGroupTasks(group);
   }catch(error){console.error(error);alert('Ajout impossible : '+(error.message||'erreur'))}
   finally{add.disabled=false}
  });
  form.append(title,description,assignee,due,add);section.append(form);
  const list=document.createElement('div');list.className='group-task-list';list.textContent='Chargement des tâches…';section.append(list);host.append(section);
  const {data:tasks,error}=await supabaseClient.from('group_tasks').select('id,title,description,assigned_to,due_at,status,created_at').eq('conversation_id',group.id).order('created_at',{ascending:false}).limit(100);
  list.innerHTML='';
  if(error){list.textContent='Impossible de charger les tâches.';console.error(error);return}
  if(!tasks?.length){list.textContent='Aucune tâche pour le moment.';return}
  tasks.forEach(task=>{
   const card=document.createElement('article');card.className='group-task-card';
   const name=document.createElement('strong');name.textContent=task.title;card.append(name);
   if(task.description){const desc=document.createElement('p');desc.textContent=task.description;card.append(desc)}
   const meta=document.createElement('small');
   const member=(group.members||[]).find(m=>m.id===task.assigned_to);
   meta.textContent=(member?'Responsable : '+(member.full_name||member.username||'Membre')+' · ':'')+(task.due_at?'Échéance : '+new Date(task.due_at).toLocaleDateString('fr-FR'):'Sans échéance');card.append(meta);
   const status=document.createElement('select');status.className='group-task-status';
   [['todo','À faire'],['in_progress','En cours'],['done','Terminée']].forEach(([value,label])=>{const o=document.createElement('option');o.value=value;o.textContent=label;status.append(o)});
   status.value=task.status;status.addEventListener('change',async()=>{status.disabled=true;const {error:updateError}=await supabaseClient.from('group_tasks').update({status:status.value,updated_at:new Date().toISOString()}).eq('id',task.id);if(updateError){alert('Modification impossible : '+updateError.message);status.value=task.status}else task.status=status.value;status.disabled=false});
   card.append(status);list.append(card);
  });
 },
 openPollComposer(){
  const editor=document.getElementById('group-poll-options-editor');editor.innerHTML='';
  this.addPollOption();this.addPollOption();
  document.getElementById('group-poll-question').value='';
  document.getElementById('group-poll-modal').classList.remove('hidden');
 },
 addPollOption(){
  const editor=document.getElementById('group-poll-options-editor');
  if(editor.children.length>=8)return;
  const input=document.createElement('input');input.type='text';input.maxLength=120;input.placeholder='Option '+(editor.children.length+1);editor.append(input);
 },
 async createPoll(){
  const group=ConversationsModule.conversations.find(c=>c.id===MessagesModule.activeConversationId&&c.is_group);
  const question=document.getElementById('group-poll-question').value.trim();
  const options=[...document.querySelectorAll('#group-poll-options-editor input')].map(x=>x.value.trim()).filter(Boolean);
  const button=document.getElementById('group-poll-create');
  if(!group||question.length<3||options.length<2){alert('Ajoutez une question et au moins deux options.');return}
  button.disabled=true;button.textContent='Publication…';
  try{
   const {data:poll,error}=await supabaseClient.from('group_polls').insert({conversation_id:group.id,question,created_by:AppController.currentUser.id}).select().single();
   if(error)throw error;
   const {error:optionError}=await supabaseClient.from('group_poll_options').insert(options.map((label,position)=>({poll_id:poll.id,label,position})));
   if(optionError)throw optionError;
   document.getElementById('group-poll-modal').classList.add('hidden');
   await this.renderGroupPolls(group.id);
  }catch(error){console.error('Création sondage impossible:',error);alert('Impossible de publier le sondage : '+(error.message||'erreur'))}
  finally{button.disabled=false;button.textContent='Publier le sondage'}
 },
 async renderGroupPolls(conversationId){
  const host=document.getElementById('group-toolbox-list');
  host.querySelector('.group-polls-section')?.remove();
  const {data:polls,error}=await supabaseClient.from('group_polls').select('id,question,created_at,closes_at,group_poll_options(id,label,position),group_poll_votes(option_id,user_id)').eq('conversation_id',conversationId).order('created_at',{ascending:false}).limit(20);
  if(error){console.warn('Sondages indisponibles:',error);return}
  const section=document.createElement('section');section.className='group-polls-section';
  const heading=document.createElement('h4');heading.textContent='Sondages du groupe';section.append(heading);
  if(!polls?.length){const empty=document.createElement('p');empty.className='group-toolbox-hint';empty.textContent='Aucun sondage pour le moment.';section.append(empty)}
  (polls||[]).forEach(poll=>{
   const card=document.createElement('article');card.className='group-poll-card-item';
   const q=document.createElement('strong');q.textContent=poll.question;card.append(q);
   const total=poll.group_poll_votes?.length||0, mine=poll.group_poll_votes?.find(v=>v.user_id===AppController.currentUser.id);
   (poll.group_poll_options||[]).sort((a,b)=>a.position-b.position).forEach(option=>{
    const count=poll.group_poll_votes?.filter(v=>v.option_id===option.id).length||0;
    const vote=document.createElement('button');vote.type='button';vote.className='group-poll-vote'+(mine?.option_id===option.id?' selected':'');
    vote.textContent=option.label+' · '+count;
    vote.disabled=!!poll.closes_at&&new Date(poll.closes_at).getTime()<=Date.now();
    vote.addEventListener('click',()=>this.castPollVote(poll.id,option.id,conversationId));card.append(vote);
   });
   const meta=document.createElement('small');meta.textContent=total+' vote(s)'+(mine?' · Votre vote est enregistré':'');card.append(meta);section.append(card);
  });
  host.append(section);
 },
 async castPollVote(pollId,optionId,conversationId){
  try{
   const {error}=await supabaseClient.from('group_poll_votes').upsert({poll_id:pollId,option_id:optionId,user_id:AppController.currentUser.id},{onConflict:'poll_id,user_id'});if(error)throw error;
   await this.renderGroupPolls(conversationId);
  }catch(error){console.error('Vote impossible:',error);alert('Votre vote n’a pas pu être enregistré : '+(error.message||'erreur'))}
 },
 async openSettings(){
  const id=MessagesModule.activeConversationId,group=ConversationsModule.conversations.find(c=>c.id===id&&c.is_group);if(!group)return;
  const admin=group.created_by===AppController.currentUser.id||group.myRole==='owner'||group.myRole==='admin';
  if(!admin){alert('Seuls les administrateurs peuvent modifier les paramètres du groupe.');return}
  this.activeGroup=group;this.renderModerationMembers(group);document.getElementById('group-settings-title').textContent=group.title||'Paramètres du groupe';
  document.getElementById('group-can-send').checked=group.group_settings?.can_send_messages!==false;
  document.getElementById('group-members-can-add').checked=group.group_settings?.members_can_add===true;
  document.getElementById('group-approval').checked=group.group_settings?.require_admin_approval===true;
  document.getElementById('group-rules').value=group.group_rules||'';
  document.getElementById('group-discussions-locked').checked=group.group_settings?.discussions_locked===true;
  this.renderSettingsPurposeOptions(group.group_settings?.purpose||'general',group.group_settings?.purpose_answer||'',group.group_settings?.enabled_tools);
  const creator=group.created_by===AppController.currentUser.id;
  document.getElementById('group-owner-tools')?.classList.toggle('hidden',!creator);
  document.getElementById('group-avatar-preview').src=group.group_avatar_url||'';
  document.getElementById('group-avatar-preview').classList.toggle('hidden',!group.group_avatar_url);
  document.getElementById('btn-delete-group').disabled=!creator;
  document.getElementById('group-settings-modal').classList.remove('hidden');
 },
 renderModerationMembers(group){
  const host=document.getElementById('group-moderation-members');if(!host)return;host.innerHTML='';
  (group.members||[]).forEach(member=>{
   if(member.id===AppController.currentUser.id)return;
   const row=document.createElement('div');row.className='group-moderation-member';
   row.append(this.avatar(member));
   const name=document.createElement('span');name.className='group-picker-name';
   const strong=document.createElement('strong');strong.textContent=member.full_name||member.username||'Membre';
   const role=document.createElement('small');role.textContent=member.role==='admin'?'Administrateur':'Membre';name.append(strong,role);row.append(name);
   const actions=document.createElement('div');actions.className='group-moderation-actions';
   if(this.activeGroup.created_by===AppController.currentUser.id && member.role!=='admin'){
    const promote=document.createElement('button');promote.type='button';promote.className='btn-secondary-sm';promote.textContent='Nommer admin';promote.title='Nommer administrateur';promote.onclick=()=>this.setAdmin(member,true);actions.append(promote);
   } else if(this.activeGroup.created_by===AppController.currentUser.id && member.role==='admin'){
    const demote=document.createElement('button');demote.type='button';demote.className='btn-secondary-sm';demote.textContent='Retirer admin';demote.title='Retirer le role administrateur';demote.onclick=()=>this.setAdmin(member,false);actions.append(demote);
   }
   const yellow=document.createElement('button');yellow.type='button';yellow.className='btn-secondary-sm';yellow.textContent='🟨';yellow.title='Donner un carton jaune';yellow.onclick=()=>this.issueCard(member,'yellow_card');
   const red=document.createElement('button');red.type='button';red.className='btn-secondary-sm';red.textContent='🟥';red.title='Donner un carton rouge et bloquer';red.onclick=()=>this.issueCard(member,'red_card');
   const remove=document.createElement('button');remove.type='button';remove.className='btn-secondary-sm';remove.textContent='Retirer';remove.title='Retirer du groupe';remove.onclick=()=>this.removeMember(member);
   actions.append(yellow,red,remove);row.append(actions);host.append(row);
  });
  if(!host.children.length)host.textContent='Aucun autre membre à gérer.';
 },
 async issueCard(member,action){
  if(!this.activeGroup||!['yellow_card','red_card'].includes(action))return;
  const reason=prompt(action==='yellow_card'?'Motif du carton jaune :':'Motif du carton rouge :');
  if(!reason?.trim())return;
  try{
   const {error}=await supabaseClient.rpc('moderate_group_member',{
    p_conversation_id:this.activeGroup.id,
    p_target_user_id:member.id,
    p_action:action,
    p_reason:reason.trim()
   });
   if(error)throw error;
   if(action==='red_card'){
    this.activeGroup.members=this.activeGroup.members.filter(m=>m.id!==member.id);
    this.renderModerationMembers(this.activeGroup);
    await ConversationsModule.loadConversations();
   }
   alert(action==='yellow_card'?'Carton jaune enregistré.':'Carton rouge appliqué : membre retiré et accès au groupe bloqué.');
  }catch(err){console.error(err);alert('Sanction impossible : '+(err.message||'erreur Supabase'))}
 },
 async removeMember(member){
  if(!this.activeGroup||!confirm('Retirer '+(member.full_name||'ce membre')+' du groupe ?'))return;
  try{
   const {error}=await supabaseClient.rpc('remove_group_member',{
    p_conversation_id:this.activeGroup.id,
    p_target_user_id:member.id,
    p_reason:'Retrait décidé par un administrateur.'
   });
   if(error)throw error;
   this.activeGroup.members=this.activeGroup.members.filter(m=>m.id!==member.id);this.renderModerationMembers(this.activeGroup);await ConversationsModule.loadConversations();
  }catch(err){console.error(err);alert('Retrait impossible : '+(err.message||'erreur Supabase'))}
 },
 async setAdmin(member,makeAdmin){
  if(!this.activeGroup||this.activeGroup.created_by!==AppController.currentUser.id)return;
  const verb=makeAdmin?'nommer administrateur':'retirer le role administrateur';
  if(!confirm('Voulez-vous '+verb+' à '+(member.full_name||member.username||'ce membre')+' ?'))return;
  try{
   const {error}=await supabaseClient.rpc('set_group_member_role',{
    p_conversation_id:this.activeGroup.id,
    p_target_user_id:member.id,
    p_role:makeAdmin?'admin':'member'
   });
   if(error)throw error;
   member.role=makeAdmin?'admin':'member';this.renderModerationMembers(this.activeGroup);
   await ConversationsModule.loadConversations();
   alert(makeAdmin?'Administrateur nommé.':'Role administrateur retiré.');
  }catch(err){console.error(err);alert('Modification du role impossible : '+(err.message||'erreur Supabase'))}
 },
 async uploadGroupAvatar(file){
  if(!this.activeGroup)return alert('Aucun groupe sélectionné.');
  if(!file.type.startsWith('image/'))return alert('Choisissez une image.');
  if(file.size>5*1024*1024)return alert('Image trop lourde (maximum 5 Mo).');
  const ext=(file.name.split('.').pop()||'jpg').toLowerCase();
  const path=AppController.currentUser.id+'/groups/'+this.activeGroup.id+'/avatar_'+Date.now()+'.'+ext;
  try{
   const {error:uploadError}=await supabaseClient.storage.from('avatars').upload(path,file,{upsert:true,contentType:file.type});
   if(uploadError)throw uploadError;
   const {data}=supabaseClient.storage.from('avatars').getPublicUrl(path);
   const {error}=await supabaseClient.from('conversations').update({group_avatar_url:data.publicUrl}).eq('id',this.activeGroup.id);
   if(error)throw error;
   this.activeGroup.group_avatar_url=data.publicUrl;
   if(AppController.activePeer?.is_group && AppController.activePeer.id===this.activeGroup.id){
    AppController.activePeer.group_avatar_url=data.publicUrl;
    AppUtils.renderAvatar(document.getElementById('peer-avatar'),document.getElementById('peer-initials'),data.publicUrl,this.activeGroup.title||'Groupe');
   }
   const preview=document.getElementById('group-avatar-preview');preview.src=data.publicUrl;preview.classList.remove('hidden');
   await ConversationsModule.loadConversations();
   alert('Photo du groupe mise a jour.');
  }catch(err){console.error(err);alert('Impossible de changer la photo : '+(err.message||'erreur Supabase'))}
 },
 async deleteGroup(){
  const group=this.activeGroup;if(!group||group.created_by!==AppController.currentUser.id)return;
  if(!confirm('Supprimer le groupe pour tous ses membres ? Une annonce de suppression restera visible dans leurs discussions.'))return;
  try{
   const now=new Date().toISOString();
   const noticeText='Ce groupe a été supprimé par son créateur. Les discussions sont désormais fermées.';
   const {data:notice,error:noticeError}=await supabaseClient.from('messages').insert({
    conversation_id:group.id,sender_id:AppController.currentUser.id,content:noticeText,type:'text'
   }).select('id').single();
   if(noticeError)throw noticeError;
   const {error}=await supabaseClient.from('conversations').update({
    group_deleted_at:now,group_deleted_by:AppController.currentUser.id,
    last_message_at:now,last_message_preview:noticeText
   }).eq('id',group.id).is('group_deleted_at',null);
   if(error){
    await supabaseClient.from('messages').delete().eq('id',notice.id).eq('sender_id',AppController.currentUser.id);
    throw error;
   }
   this.closeSettings();
   await ConversationsModule.loadConversations();
   document.getElementById('message-input').disabled=true;
   document.getElementById('message-input').placeholder='Ce groupe a été supprimé.';
   document.getElementById('btn-send-message').disabled=true;
   document.getElementById('btn-record-audio').disabled=true;
   document.getElementById('peer-status-text').textContent='Groupe supprimé par son créateur';
   alert('Le groupe a été supprimé. Tous les membres verront l’annonce dans leurs discussions.');
   AppController.closeMobileChat();
  }catch(err){console.error(err);alert('Suppression impossible : '+(err.message||'erreur Supabase'))}
 },
 closeSettings(){document.getElementById('group-settings-modal').classList.add('hidden');this.activeGroup=null},
 async saveSettings(){
  if(!this.activeGroup)return;const btn=document.getElementById('btn-save-group-settings');btn.disabled=true;
  try{
   const settings={...(this.activeGroup.group_settings||{}),can_send_messages:document.getElementById('group-can-send').checked,members_can_add:document.getElementById('group-members-can-add').checked,require_admin_approval:document.getElementById('group-approval').checked,discussions_locked:document.getElementById('group-discussions-locked').checked,purpose:document.getElementById('group-purpose-settings').value,purpose_answer:document.getElementById('group-purpose-settings-answer').value.trim(),enabled_tools:[...document.querySelectorAll('#group-purpose-settings-tools input[type="checkbox"]:checked')].map(input=>input.value),purpose_version:1};
   const rules=document.getElementById('group-rules').value.trim();
   const {error}=await supabaseClient.from('conversations').update({group_settings:settings,group_rules:rules}).eq('id',this.activeGroup.id);if(error)throw error;
   this.activeGroup.group_settings=settings;this.activeGroup.group_rules=rules;await ConversationsModule.loadConversations();this.closeSettings();alert('Paramètres du groupe enregistrés.');
  }catch(err){console.error(err);alert('Enregistrement impossible : '+(err.message||'erreur Supabase'))}
  finally{btn.disabled=false}
 }
};
document.addEventListener('DOMContentLoaded',()=>GroupChatModule.init());