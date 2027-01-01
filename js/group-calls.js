/* PulseChat — appels de groupe LiveKit (module séparé des appels 1:1) */
const GroupCallsModule = {
  room:null, call:null, callType:'audio', incoming:false, localTracks:[],
  get isActive(){return !!this.room || !!this.call;},
  async startCall(type){
    const peer=CallsModule.activePeer;
    if(!CallsModule.activeConversationId || !peer?.is_group) return;
    if(this.isActive || CallsModule.currentCall || CallsModule.incomingCall){alert('Un appel est déjà en cours.');return;}
    if(!window.LivekitClient){alert('Le module LiveKit ne s’est pas chargé. Vérifiez votre connexion Internet.');return;}
    if(!navigator.mediaDevices?.getUserMedia){alert('Les appels nécessitent un navigateur compatible en HTTPS.');return;}
    try{
      this.callType=type; this.incoming=false;
      const {data:call,error}=await supabaseClient.from('calls')
        .insert({conversation_id:CallsModule.activeConversationId,initiator_id:CallsModule.userId,call_type:type,status:'ringing'})
        .select('*').single();
      if(error) throw error;
      this.call=call; CallsModule.currentCall=call;
      const {error:joinError}=await supabaseClient.rpc('join_pulsechat_call',{p_call_id:call.id});
      if(joinError) throw joinError;
      const {data:invited,error:inviteError}=await supabaseClient.rpc('invite_pulsechat_call_participants',{p_call_id:call.id});
      if(inviteError) throw inviteError;
      this.showUI(type==='video'?'Appel vidéo de groupe':'Appel audio de groupe',
        'Invitation des membres…');
      await this.connect();
      CallsModule.startDurationTimer(new Date().toISOString());
      CallsModule.updateText('Appel de groupe connecté');
      this.renderParticipants();
    }catch(error){
      console.error('Appel de groupe LiveKit:',error);
      alert(error?.message || 'Impossible de démarrer l’appel de groupe.');
      await this.leave(false);
    }
  },
  async handleIncoming(call){
    if(this.isActive || CallsModule.currentCall || CallsModule.incomingCall) return;
    this.call=call; this.callType=call.call_type; this.incoming=true;
    const {data:caller}=await supabaseClient.from('profiles')
      .select('full_name,username').eq('id',call.initiator_id).maybeSingle();
    this.showUI(this.callType==='video'?'Appel vidéo de groupe entrant':'Appel audio de groupe entrant',
      (caller?.full_name||caller?.username||'Un membre')+' lance un appel de groupe.');
    const controls=document.getElementById('group-call-controls');
    controls?.classList.remove('hidden');
    document.getElementById('group-call-accept').classList.remove('hidden');
    document.getElementById('group-call-decline').classList.remove('hidden');
  },
  showUI(title,subtitle){
    const modal=document.getElementById('call-modal');
    if(!modal)return;
    modal.classList.remove('hidden');
    document.getElementById('call-avatar')?.classList.add('hidden');
    document.getElementById('call-title').textContent=title;
    document.getElementById('call-subtitle').textContent=subtitle;
    document.getElementById('call-state-label').textContent='PulseChat · LiveKit';
    ['call-video-stage','call-remote-audio','call-incoming-actions','btn-call-enable-audio',
     'btn-call-mute','btn-call-camera','btn-call-screen','btn-call-speaker'].forEach(id=>{
      document.getElementById(id)?.classList.add('hidden');
    });
    let grid=document.getElementById('group-call-grid');
    if(!grid){
      grid=document.createElement('div');grid.id='group-call-grid';grid.className='group-call-grid';
      const card=modal.querySelector('.call-card');
      card?.insertBefore(grid,document.getElementById('call-controls-anchor')||card.querySelector('.call-controls'));
    }
    grid.classList.remove('hidden');grid.replaceChildren();
    let controls=document.getElementById('group-call-controls');
    if(!controls){
      controls=document.createElement('div');controls.id='group-call-controls';controls.className='group-call-controls';
      controls.innerHTML='<button type="button" id="group-call-mic" class="btn-secondary-sm">Micro</button><button type="button" id="group-call-camera" class="btn-secondary-sm">Caméra</button><button type="button" id="group-call-accept" class="btn-primary hidden">Rejoindre</button><button type="button" id="group-call-decline" class="btn-secondary-sm hidden">Refuser</button><button type="button" id="group-call-leave" class="btn-danger">Quitter</button>';
      card?.appendChild(controls);
      controls.querySelector('#group-call-mic').addEventListener('click',()=>this.toggleMic());
      controls.querySelector('#group-call-camera').addEventListener('click',()=>this.toggleCamera());
      controls.querySelector('#group-call-accept').addEventListener('click',()=>this.accept());
      controls.querySelector('#group-call-decline').addEventListener('click',()=>this.decline());
      controls.querySelector('#group-call-leave').addEventListener('click',()=>this.leave());
    }
    controls.classList.remove('hidden');
    document.getElementById('btn-call-end')?.classList.add('hidden');
  },
  async connect(){
    const {data:sessionData}=await supabaseClient.auth.getSession();
    const accessToken=sessionData?.session?.access_token;
    if(!accessToken)throw new Error('Session PulseChat expirée. Reconnectez-vous.');
    const {data,error}=await supabaseClient.functions.invoke('pulsechat-livekit-token',{
      body:{callId:this.call.id},
      headers:{Authorization:'Bearer '+accessToken}
    });
    if(error)throw error;
    if(!data?.serverUrl||!data?.token)throw new Error(data?.error||'Jeton LiveKit indisponible. Configurez d’abord le serveur LiveKit.');
    const room=new LivekitClient.Room({adaptiveStream:true,dynacast:true});
    this.room=room;
    room.on(LivekitClient.RoomEvent.TrackSubscribed,(track,publication,participant)=>this.attachTrack(track,participant));
    room.on(LivekitClient.RoomEvent.TrackUnsubscribed,(track)=>this.detachTrack(track));
    room.on(LivekitClient.RoomEvent.ParticipantConnected,()=>this.renderParticipants());
    room.on(LivekitClient.RoomEvent.ParticipantDisconnected,()=>this.renderParticipants());
    room.on(LivekitClient.RoomEvent.Disconnected,()=>this.renderParticipants());
    await room.connect(data.serverUrl,data.token);
    await room.localParticipant.setMicrophoneEnabled(true);
    if(this.callType==='video')await room.localParticipant.setCameraEnabled(true);
    this.renderParticipants();
  },
  async accept(){
    if(!this.call)return;
    try{
      const {error}=await supabaseClient.rpc('join_pulsechat_call',{p_call_id:this.call.id});
      if(error)throw error;
      this.incoming=false;CallsModule.currentCall=this.call;CallsModule.incomingCall=null;
      document.getElementById('group-call-accept')?.classList.add('hidden');
      document.getElementById('group-call-decline')?.classList.add('hidden');
      await this.connect();
      CallsModule.startDurationTimer(this.call.answered_at||new Date().toISOString());
      CallsModule.updateText('Connecté à l’appel de groupe');
    }catch(error){console.error(error);alert(error?.message||'Impossible de rejoindre cet appel.');await this.leave(false);}
  },
  async decline(){
    if(!this.call)return;
    await supabaseClient.from('call_participants').update({status:'declined'}).eq('call_id',this.call.id).eq('user_id',CallsModule.userId);
    this.leave(false);
  },
  async toggleMic(){
    if(!this.room)return;
    const enabled=!!this.room.localParticipant.isMicrophoneEnabled;
    await this.room.localParticipant.setMicrophoneEnabled(!enabled);
    document.getElementById('group-call-mic').textContent=enabled?'Activer micro':'Couper micro';
  },
  async toggleCamera(){
    if(!this.room)return;
    const enabled=!!this.room.localParticipant.isCameraEnabled;
    await this.room.localParticipant.setCameraEnabled(!enabled);
    document.getElementById('group-call-camera').textContent=enabled?'Activer caméra':'Couper caméra';
  },
  attachTrack(track,participant){
    const grid=document.getElementById('group-call-grid');if(!grid)return;
    const tile=this.getTile(participant);
    const element=track.attach();
    element.autoplay=true;element.playsInline=true;
    if(track.kind==='video'){element.className='group-call-video';tile.prepend(element);}
    else {element.className='group-call-audio';tile.append(element);}
  },
  detachTrack(track){track.detach().forEach(el=>el.remove());},
  getTile(participant){
    const grid=document.getElementById('group-call-grid');
    let tile=grid.querySelector('[data-participant="'+CSS.escape(participant.identity)+'"]');
    if(!tile){tile=document.createElement('div');tile.className='group-call-tile';tile.dataset.participant=participant.identity;
      const name=document.createElement('span');name.className='group-call-name';name.textContent=participant.name||participant.identity.slice(0,8);
      tile.append(name);grid.append(tile);}
    return tile;
  },
  renderParticipants(){
    if(!this.room)return;
    const grid=document.getElementById('group-call-grid');if(!grid)return;
    const participants=[this.room.localParticipant,...this.room.remoteParticipants.values()];
    const existing=new Set(participants.map(p=>p.identity));
    [...grid.children].forEach(tile=>{if(!existing.has(tile.dataset.participant))tile.remove();});
    participants.forEach(p=>this.getTile(p));
    document.getElementById('call-subtitle').textContent=participants.length+' participant(s) connecté(s)';
  },
  async leave(notify=true){
    const call=this.call;
    if(this.room){try{await this.room.disconnect();}catch(_){}this.room=null;}
    document.getElementById('group-call-grid')?.classList.add('hidden');
    document.getElementById('group-call-controls')?.classList.add('hidden');
    CallsModule.stopDurationTimer();
    if(call && notify && !this.incoming){
      const {error}=await supabaseClient.rpc('leave_pulsechat_call',{p_call_id:call.id});
      if(error)console.warn('Sortie de l’appel de groupe:',error);
    }
    this.call=null;this.incoming=false;CallsModule.currentCall=null;CallsModule.incomingCall=null;
    CallsModule.resetUI();
  }
};
window.GroupCallsModule=GroupCallsModule;
