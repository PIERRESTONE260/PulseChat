/* PulseChat WebRTC calls — appels audio/vidéo 1:1 */
const CallsModule = {
  userId:null, activeConversationId:null, activePeer:null, incomingPeer:null, channel:null, pc:null,
  localStream:null, screenStream:null, screenSharing:false, currentCall:null, incomingCall:null, callType:'audio',
  durationInterval:null, callStartedAt:null, qualityInterval:null, qualityPrevious:new Map(), adaptiveVideoQuality:null,
  queuedIce:[], pendingSignals:[], muted:false, cameraOff:false, listener:null, ringTimer:null, inboxReady:false,
  historyFilter:'all', historyRequest:0,
  async init(userId){
    this.userId=userId; this.bindUI();
    try{
      const {data:{session},error}=await supabaseClient.auth.getSession();
      if(error)throw error;
      if(!session?.access_token)throw new Error('Session utilisateur absente pour la signalisation des appels.');
      await supabaseClient.realtime.setAuth(session.access_token);
    }catch(error){
      console.error('Authentification Realtime des appels:',error);
      throw error;
    }
    this.listener=supabaseClient.channel('pulsechat-calls-inbox',{config:{private:true}})
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'calls'},p=>this.handleIncomingRow(p.new))
      .on('postgres_changes',{event:'UPDATE',schema:'public',table:'calls'},p=>this.handleCallUpdate(p.new));
    await new Promise(resolve=>{
      this.listener.subscribe((status,err)=>{
        if(status==='SUBSCRIBED'){this.inboxReady=true;resolve();}
        if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'){this.inboxReady=false;console.warn('Écoute des appels indisponible:',status,err);resolve();}
      });
    });
    await this.loadPendingCalls();
  },
  setActiveConversation(id,peer){
    this.activeConversationId=id; this.activePeer=peer||null;
    const disabled=!id||!!peer?.group_deleted_at;
    ['btn-audio-call','btn-video-call'].forEach(k=>{const b=document.getElementById(k);if(b)b.disabled=disabled;});
  },
  bindUI(){
    document.getElementById('btn-audio-call')?.addEventListener('click',()=>this.startCall('audio'));
    document.getElementById('btn-video-call')?.addEventListener('click',()=>this.startCall('video'));
    document.getElementById('btn-call-accept')?.addEventListener('click',()=>this.acceptIncoming());
    document.getElementById('btn-call-reject')?.addEventListener('click',()=>this.rejectIncoming());
    document.getElementById('btn-call-end')?.addEventListener('click',()=>this.endCall());
    document.getElementById('btn-call-mute')?.addEventListener('click',()=>this.toggleMute());
    document.getElementById('btn-call-camera')?.addEventListener('click',()=>this.toggleCamera());
    document.getElementById('btn-call-screen')?.addEventListener('click',()=>this.toggleScreenShare());
    document.getElementById('btn-call-speaker')?.addEventListener('click',()=>this.toggleSpeaker());
    document.getElementById('btn-call-enable-audio')?.addEventListener('click',()=>this.playRemoteMedia());
    document.getElementById('btn-refresh-call-history')?.addEventListener('click',()=>this.loadHistory());
    document.querySelectorAll('[data-call-filter]').forEach(button=>{
      button.addEventListener('click',()=>{
        this.historyFilter=button.dataset.callFilter==='missed'?'missed':'all';
        document.querySelectorAll('[data-call-filter]').forEach(item=>{
          const active=item===button;
          item.classList.toggle('active',active);
          item.setAttribute('aria-pressed',String(active));
        });
        this.renderHistory();
      });
    });
  },
  async loadHistory(){
    const list=document.getElementById('call-history-list');
    const loading=document.getElementById('call-history-loading');
    const empty=document.getElementById('call-history-empty');
    if(!list||!this.userId)return;
    const request=++this.historyRequest;
    loading?.classList.remove('hidden');
    empty?.classList.add('hidden');
    try{
      const {data:calls,error}=await supabaseClient.from('calls')
        .select('id,conversation_id,initiator_id,call_type,status,created_at,answered_at,ended_at,ended_by')
        .order('created_at',{ascending:false}).limit(100);
      if(error)throw error;
      if(request!==this.historyRequest)return;
      this.historyRows=calls||[];
      const conversationIds=[...new Set(this.historyRows.map(row=>row.conversation_id).filter(Boolean))];
      this.historyPeers=new Map();
      if(conversationIds.length){
        const {data:members,error:membersError}=await supabaseClient.from('conversation_members')
          .select('conversation_id,user_id,profiles:user_id (id,full_name,username,avatar_url)')
          .in('conversation_id',conversationIds).neq('user_id',this.userId);
        if(membersError)throw membersError;
        (members||[]).forEach(member=>{
          if(member.profiles)this.historyPeers.set(member.conversation_id,member.profiles);
        });
      }
      if(request===this.historyRequest)this.renderHistory();
    }catch(error){
      if(request!==this.historyRequest)return;
      console.warn('Historique des appels indisponible:',error);
      list.replaceChildren();
      if(empty){empty.textContent='Impossible de charger les appels. Réessayez.';empty.classList.remove('hidden');}
    }finally{
      if(request===this.historyRequest)loading?.classList.add('hidden');
    }
  },
  renderHistory(){
    const list=document.getElementById('call-history-list');
    const empty=document.getElementById('call-history-empty');
    if(!list)return;
    list.replaceChildren();
    const rows=(this.historyRows||[]).filter(call=>
      this.historyFilter==='all' || (call.status==='missed' && call.initiator_id!==this.userId)
    );
    if(!rows.length){
      if(empty){
        empty.textContent=this.historyFilter==='missed'?'Aucun appel manqué.':'Aucun appel pour le moment.';
        empty.classList.remove('hidden');
      }
      return;
    }
    empty?.classList.add('hidden');
    rows.forEach(call=>{
      const incoming=call.initiator_id!==this.userId;
      const missed=call.status==='missed'&&incoming;
      const peer=this.historyPeers?.get(call.conversation_id)||null;
      const name=peer?.full_name||peer?.username||'Correspondant';
      const li=document.createElement('li');
      li.className='call-history-row';
      const avatar=document.createElement('div');
      avatar.className='call-history-avatar';
      if(peer?.avatar_url){
        const img=document.createElement('img');img.src=peer.avatar_url;img.alt='';img.loading='lazy';
        img.onerror=()=>img.remove();avatar.append(img);
      }else avatar.textContent=(name.trim().charAt(0)||'?').toUpperCase();
      const direction=document.createElement('span');
      direction.className='call-history-direction'+(missed?' missed':'');
      direction.textContent=incoming?'↙':'↗';
      avatar.append(direction);
      const body=document.createElement('div');body.className='call-history-body';
      const title=document.createElement('strong');title.textContent=name;
      const meta=document.createElement('span');meta.className='call-history-meta';
      const kind=call.call_type==='video'?'Appel vidéo':'Appel audio';
      const outcome=missed?'Appel manqué':
        call.status==='missed'?'Sans réponse':
        call.status==='rejected'?(incoming?'Refusé':'Refusé par le correspondant'):
        call.status==='cancelled'?'Annulé':
        call.status==='ringing'?'En attente':
        call.status==='active'?'En cours':'Terminé';
      meta.textContent=kind+' · '+outcome;
      if(missed)meta.classList.add('missed');
      const time=document.createElement('small');time.className='call-history-time';
      const date=new Date(call.created_at);
      time.textContent=Number.isNaN(date.getTime())?'':date.toLocaleString('fr-FR',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'});
      body.append(title,meta,time);
      const actions=document.createElement('div');actions.className='call-history-actions';
      const recall=document.createElement('button');recall.type='button';recall.className='call-history-recall';
      recall.textContent='Rappeler';recall.setAttribute('aria-label','Rappeler '+name);
      recall.disabled=!peer;
      recall.addEventListener('click',()=>this.callBack(call,peer));
      actions.append(recall);
      li.append(avatar,body,actions);list.append(li);
    });
  },
  async callBack(call,peer){
    if(!call?.conversation_id||!peer)return;
    const profile={...peer,id:peer.id,is_group:false};
    await AppController.openConversation(call.conversation_id,profile);
    await this.startCall(call.call_type==='video'?'video':'audio');
  },
  async loadPendingCalls(){
    const {data,error}=await supabaseClient.from('calls').select('*').eq('status','ringing').neq('initiator_id',this.userId).order('created_at',{ascending:false}).limit(5);
    if(error){console.warn('Appels entrants:',error.message);return;}
    (data||[]).forEach(row=>this.handleIncomingRow(row));
  },
  async handleIncomingRow(row){
    if(!row||row.initiator_id===this.userId||row.status!=='ringing'||this.currentCall||this.incomingCall||this.incomingLookup)return;
    this.incomingLookup=true;
    try{
      const {data:member,error:memberError}=await supabaseClient.from('conversation_members')
        .select('conversation_id').eq('conversation_id',row.conversation_id).eq('user_id',this.userId).maybeSingle();
      if(memberError)throw memberError;
      if(!member)return;
      const {data:conversation,error:conversationError}=await supabaseClient.from('conversations').select('is_group').eq('id',row.conversation_id).maybeSingle();
      if(conversationError)throw conversationError;
      if(conversation?.is_group && window.GroupCallsModule){await window.GroupCallsModule.handleIncoming(row);return;}
      this.incomingCall=row;this.callType=row.call_type;
      const {data:caller,error:callerError}=await supabaseClient.from('profiles')
        .select('id,full_name,username,avatar_url').eq('id',row.initiator_id).maybeSingle();
      if(callerError)throw callerError;
      this.incomingPeer=caller||null;
      const callerName=caller?.full_name||caller?.username||'Votre correspondant';
      this.showUI(row.call_type==='video'?'Appel vidéo entrant':'Appel audio entrant',callerName+' vous appelle.');
      document.getElementById('call-incoming-actions')?.classList.remove('hidden');
      document.getElementById('btn-call-end')?.classList.add('hidden');
      document.getElementById('btn-call-camera')?.classList.toggle('hidden',row.call_type!=='video');
      document.getElementById('btn-call-screen')?.classList.toggle('hidden',row.call_type!=='video'||!navigator.mediaDevices?.getDisplayMedia);
      await this.connectChannel(row.id);
    }catch(err){
      console.error('Traitement de l’appel entrant:',err);
      if(this.incomingCall?.id===row.id){this.incomingCall=null;this.resetUI();}
    }finally{
      this.incomingLookup=false;
    }
  },
  handleCallUpdate(row){
    if(!row)return;
    if(window.GroupCallsModule?.isActive && window.GroupCallsModule.call?.id===row.id && ['rejected','cancelled','ended','missed'].includes(row.status)){
      window.GroupCallsModule.leave(false);return;
    }
    const active=this.currentCall||this.incomingCall;
    if(!active||active.id!==row.id)return;
    if(row.status==='active'){
      if(this.ringTimer){clearTimeout(this.ringTimer);this.ringTimer=null;}
      if(this.currentCall)this.currentCall.status='active';
      this.startDurationTimer(row.answered_at || new Date().toISOString());
      this.updateText('Connecté');
      return;
    }
    if(['rejected','cancelled','ended','missed'].includes(row.status)){
      if(this.ringTimer){clearTimeout(this.ringTimer);this.ringTimer=null;}
      this.updateText(row.status==='rejected'?'Appel refusé':row.status==='missed'?'Appel manqué':'Appel terminé');
      this.currentCall=null;this.incomingCall=null;this.resetUI();
    }
  },
  async startCall(type){
    if(this.activePeer?.is_group){return window.GroupCallsModule?.startCall(type);}
    if(!this.activeConversationId||!this.activePeer)return;
    if(!navigator.mediaDevices?.getUserMedia){alert('Les appels nécessitent un navigateur compatible en HTTPS.');return;}
    try{
      this.callType=type;
      const {data,error}=await supabaseClient.from('calls').insert({conversation_id:this.activeConversationId,initiator_id:this.userId,call_type:type,status:'ringing'}).select('*').single();
      if(error)throw error;
      this.currentCall=data;
      const part=await supabaseClient.from('call_participants').insert({call_id:data.id,user_id:this.userId,status:'joined',joined_at:new Date().toISOString()});
      if(part.error)throw part.error;
      this.showUI(type==='video'?'Appel vidéo':'Appel audio','Appel vers '+(this.activePeer.full_name||'votre contact')+'…');
      document.getElementById('btn-call-camera')?.classList.toggle('hidden',type!=='video');
      document.getElementById('btn-call-screen')?.classList.toggle('hidden',type!=='video'||!navigator.mediaDevices?.getDisplayMedia);
      await this.prepareMedia(type);await this.connectChannel(data.id);await this.createPeer();
      this.updateText('Sonnerie…');
      this.ringTimer=setTimeout(async()=>{
        if(this.currentCall?.id===data.id&&this.currentCall.status==='ringing'){
          await supabaseClient.from('calls').update({status:'missed',ended_at:new Date().toISOString(),ended_by:this.userId}).eq('id',data.id);
          this.currentCall=null;this.resetUI();
        }
      },45000);
    }catch(err){console.error('Appel impossible:',err);alert(this.mediaError(err));await this.endCall(false);}
  },
  async acceptIncoming(){
    if(!this.incomingCall)return;
    try{
      const row=this.incomingCall;this.currentCall=row;this.incomingCall=null;
      const {data:joinResult,error:joinError}=await supabaseClient.rpc('join_pulsechat_call',{p_call_id:row.id});
      if(joinError)throw joinError;
      await this.prepareMedia(row.call_type);await this.createPeer();
      const answeredAt = new Date().toISOString();
      this.startDurationTimer(answeredAt);
      document.getElementById('call-incoming-actions')?.classList.add('hidden');
      document.getElementById('btn-call-end')?.classList.remove('hidden');
      await this.sendSignal('ready',{});
      this.updateText('Connexion en cours…');
    }catch(err){console.error('Acceptation appel:',err);alert(this.mediaError(err));await this.endCall(false);}
  },
  async prepareMedia(type){
    this.localStream=await navigator.mediaDevices.getUserMedia({audio:true,video:type==='video'?{facingMode:'user'}:false});
    if(type==='video'){
      const local=document.getElementById('call-local-video');if(local)local.srcObject=this.localStream;
      document.getElementById('call-video-stage')?.classList.remove('hidden');
    }
  },
  async connectChannel(id){
    if(this.channel)await supabaseClient.removeChannel(this.channel);
    this.channel=supabaseClient.channel('call:'+id,{config:{private:true,broadcast:{ack:true,self:false}}});
    this.channel.on('broadcast',{event:'signal'},({payload})=>this.onSignal(payload));
    await new Promise((resolve,reject)=>this.channel.subscribe(s=>{
      if(s==='SUBSCRIBED')resolve();
      if(s==='CHANNEL_ERROR'||s==='TIMED_OUT')reject(new Error('Canal privé Realtime refusé. Vérifiez le réglage d’accès Realtime.'));
    }));
  },
  async createPeer(){
    let configuredIce=Array.isArray(window.PULSECHAT_ICE_SERVERS)&&window.PULSECHAT_ICE_SERVERS.length
      ? window.PULSECHAT_ICE_SERVERS
      : null;
    if(!configuredIce){
      try{
        const {data,error}=await supabaseClient.functions.invoke('pulsechat-ice-config',{method:'GET'});
        if(error)throw error;
        if(!Array.isArray(data?.iceServers)||!data.iceServers.length)throw new Error('Configuration TURN invalide.');
        configuredIce=data.iceServers;
      }catch(err){
        console.warn('Configuration TURN indisponible, utilisation du STUN de secours:',err);
        configuredIce=[{urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun1.l.google.com:19302'}];
      }
    }
    this.pc=new RTCPeerConnection({iceServers:configuredIce});
    this.localStream?.getTracks().forEach(t=>this.pc.addTrack(t,this.localStream));
    this.pc.onicecandidate=e=>{if(e.candidate)this.sendSignal('ice',e.candidate.toJSON()).catch(console.warn);};
    this.pc.ontrack=e=>{
      const stream=e.streams[0];
      const target=this.callType==='video'?document.getElementById('call-remote-video'):document.getElementById('call-remote-audio');
      if(target){
        target.srcObject=stream;
        if(this.callType==='video')target.playsInline=true;
        this.playRemoteMedia();
      }
    };
    this.pc.onconnectionstatechange=()=>{
      if(this.pc?.connectionState==='connected'){
        this.updateText('Connecté');
        this.startQualityMonitor();
      }
      if(['failed','disconnected'].includes(this.pc?.connectionState)){
        this.updateText('Connexion interrompue…');
        this.renderQuality('weak','Connexion instable');
      }
    };
    const pending=this.pendingSignals.splice(0);
    for(const signal of pending)await this.onSignal(signal);
  },
  startQualityMonitor(){
    this.stopQualityMonitor();
    this.qualityPrevious=new Map();
    this.renderQuality('good','Analyse du réseau…');
    this.qualityInterval=setInterval(()=>this.measureConnectionQuality(),3000);
    this.measureConnectionQuality();
  },
  stopQualityMonitor(){
    if(this.qualityInterval){clearInterval(this.qualityInterval);this.qualityInterval=null;}
    this.qualityPrevious=new Map();
  },
  renderQuality(level,label){
    const el=document.getElementById('call-quality-status');
    if(!el)return;
    el.dataset.quality=level;
    el.textContent=label;
    el.classList.remove('hidden');
  },
  async applyAdaptiveVideoQuality(level){
    if(this.callType!=='video'||!this.pc)return;
    if(this.adaptiveVideoQuality===level)return;
    const profiles={
      good:{bitrate:1600000,scale:1,framerate:30},
      fair:{bitrate:650000,scale:1.5,framerate:24},
      weak:{bitrate:280000,scale:2.5,framerate:15}
    };
    const profile=profiles[level]||profiles.good;
    const senders=this.pc.getSenders().filter(sender=>sender.track?.kind==='video');
    for(const sender of senders){
      try{
        const parameters=sender.getParameters();
        if(!parameters.encodings||!parameters.encodings.length)parameters.encodings=[{}];
        parameters.encodings=parameters.encodings.map(encoding=>({
          ...encoding,
          maxBitrate:profile.bitrate,
          maxFramerate:profile.framerate,
          scaleResolutionDownBy:Math.max(Number(encoding.scaleResolutionDownBy)||1,profile.scale)
        }));
        await sender.setParameters(parameters);
      }catch(error){
        console.debug('Adaptation vidéo non prise en charge par ce navigateur:',error);
      }
    }
    this.adaptiveVideoQuality=level;
    const names={good:'Vidéo HD',fair:'Vidéo adaptée au réseau',weak:'Vidéo économe en données'};
    const el=document.getElementById('call-quality-status');
    if(el)el.title=names[level]||'Qualité vidéo adaptative';
  },
  async measureConnectionQuality(){
    const pc=this.pc;
    if(!pc||pc.connectionState==='closed'||typeof pc.getStats!=='function')return;
    try{
      const stats=await pc.getStats();
      let lost=0,received=0,jitter=0,rtt=0,bytes=0;
      stats.forEach(report=>{
        if(report.type==='inbound-rtp'&&!report.isRemote){
          lost+=Number(report.packetsLost||0);
          received+=Number(report.packetsReceived||0);
          jitter=Math.max(jitter,Number(report.jitter||0));
        }
        if(report.type==='candidate-pair'&&report.state==='succeeded'&&report.nominated){
          rtt=Math.max(rtt,Number(report.currentRoundTripTime||0));
        }
        if((report.type==='inbound-rtp'||report.type==='outbound-rtp')&&!report.isRemote){
          bytes+=Number(report.bytesReceived||report.bytesSent||0);
        }
      });
      const loss=received+lost?lost/(received+lost):0;
      const level=(loss>0.08||rtt>0.5||jitter>0.08)?'weak':
        (loss>0.03||rtt>0.25||jitter>0.035)?'fair':'good';
      const labels={good:'Connexion excellente',fair:'Réseau moyen',weak:'Réseau faible'};
      this.renderQuality(level,labels[level]);
      await this.applyAdaptiveVideoQuality(level);
    }catch(error){console.debug('Mesure qualité appel indisponible:',error);}
  },
  async onSignal(s){
    if(!s||s.from===this.userId)return;
    if(s.type==='hangup'){await this.endCall(true);return;}
    if(!this.pc){this.pendingSignals.push(s);return;}
    try{
      if(s.type==='ready'&&this.currentCall&&this.pc&&!this.pc.localDescription){
        const offer=await this.pc.createOffer();await this.pc.setLocalDescription(offer);await this.sendSignal('offer',offer);
      }else if(s.type==='offer'&&this.pc){
        await this.pc.setRemoteDescription(new RTCSessionDescription(s.data));
        const answer=await this.pc.createAnswer();await this.pc.setLocalDescription(answer);await this.sendSignal('answer',answer);
        this.updateText('Connexion en cours…');
      }else if(s.type==='answer'&&this.pc){
        await this.pc.setRemoteDescription(new RTCSessionDescription(s.data));
      }else if(s.type==='ice'&&this.pc){
        if(this.pc.remoteDescription)await this.pc.addIceCandidate(new RTCIceCandidate(s.data));else this.queuedIce.push(s.data);
      }
      if(this.pc?.remoteDescription&&this.queuedIce.length){
        for(const c of this.queuedIce.splice(0))await this.pc.addIceCandidate(new RTCIceCandidate(c));
      }
    }catch(err){console.error('Signalisation WebRTC:',err);this.updateText('Erreur de connexion');}
  },
  async sendSignal(type,data){
    if(!this.channel)throw new Error('Canal de signalisation absent.');
    const status=await this.channel.send({type:'broadcast',event:'signal',payload:{type,data,from:this.userId}});
    if(status!=='ok')throw new Error('Échec de transmission du signal Realtime ('+status+').');
  },
  showUI(title,subtitle){
    document.getElementById('call-modal')?.classList.remove('hidden');
    document.getElementById('call-title').textContent=title;this.updateText(subtitle);
    document.getElementById('call-state-label').textContent='PulseChat • Appel privé';
    const avatar=document.getElementById('call-avatar');
    const displayPeer=this.incomingPeer||this.activePeer;
    if(avatar){
      const displayName=displayPeer?.full_name||displayPeer?.username||'PulseChat';
      avatar.textContent=displayName.trim().charAt(0).toUpperCase();
      avatar.style.backgroundImage=displayPeer?.avatar_url?'url("'+String(displayPeer.avatar_url).replace(/["\\\\]/g,'')+'")':'';
      avatar.classList.toggle('has-photo',!!displayPeer?.avatar_url);
    }
    document.getElementById('call-incoming-actions')?.classList.add('hidden');
    document.getElementById('btn-call-end')?.classList.remove('hidden');
  },
  updateText(s){const el=document.getElementById('call-subtitle');if(el)el.textContent=s;},
  startDurationTimer(startedAt){
    this.stopDurationTimer();
    this.callStartedAt = new Date(startedAt || Date.now()).getTime();
    const el = document.getElementById('call-duration');
    if(!el)return;
    const render = () => {
      const elapsed = Math.max(0, Math.floor((Date.now() - this.callStartedAt) / 1000));
      const hours = Math.floor(elapsed / 3600);
      const minutes = Math.floor((elapsed % 3600) / 60);
      const seconds = elapsed % 60;
      el.textContent = hours > 0
        ? `${String(hours).padStart(2,'0')}:${String(minutes).padStart(2,'0')}:${String(seconds).padStart(2,'0')}`
        : `${String(minutes).padStart(2,'0')}:${String(seconds).padStart(2,'0')}`;
      el.classList.remove('hidden');
    };
    render();
    this.durationInterval = setInterval(render, 1000);
  },
  stopDurationTimer(){
    if(this.durationInterval){clearInterval(this.durationInterval);this.durationInterval=null;}
    this.callStartedAt=null;
    document.getElementById('call-duration')?.classList.add('hidden');
  },
  toggleMute(){this.muted=!this.muted;this.localStream?.getAudioTracks().forEach(t=>t.enabled=!this.muted);document.getElementById('btn-call-mute')?.classList.toggle('is-off',this.muted);},
  toggleCamera(){this.cameraOff=!this.cameraOff;this.localStream?.getVideoTracks().forEach(t=>t.enabled=!this.cameraOff);document.getElementById('btn-call-camera')?.classList.toggle('is-off',this.cameraOff);},
  async toggleScreenShare(){
    if(this.callType!=='video'||!this.pc)return;
    if(this.screenSharing){await this.stopScreenShare();return;}
    if(!navigator.mediaDevices?.getDisplayMedia){this.updateText('Le partage d’écran n’est pas pris en charge par ce navigateur.');return;}
    try{
      const stream=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:{ideal:15,max:24}},audio:false});
      const track=stream.getVideoTracks()[0];
      if(!track)throw new Error('Aucune image d’écran disponible.');
      const sender=this.pc.getSenders().find(item=>item.track?.kind==='video');
      if(!sender)throw new Error('Piste vidéo de l’appel introuvable.');
      this.screenStream=stream;
      await sender.replaceTrack(track);
      this.screenSharing=true;
      const preview=document.getElementById('call-local-video');
      if(preview){preview.srcObject=stream;preview.classList.add('is-screen-preview');}
      const button=document.getElementById('btn-call-screen');
      button?.classList.add('is-off');
      button?.setAttribute('aria-label','Arrêter le partage d’écran');
      button?.setAttribute('title','Arrêter le partage');
      track.addEventListener('ended',()=>this.stopScreenShare(),{once:true});
      this.updateText('Partage d’écran en cours');
    }catch(error){
      if(error?.name==='NotAllowedError'||error?.name==='AbortError')return;
      console.warn('Partage d’écran impossible:',error);
      this.updateText(error?.message||'Impossible de partager l’écran.');
    }
  },
  async stopScreenShare(){
    if(!this.screenSharing&&!this.screenStream)return;
    const sender=this.pc?.getSenders().find(item=>item.track?.kind==='video');
    const camera=this.localStream?.getVideoTracks()[0]||null;
    try{if(sender)await sender.replaceTrack(camera);}catch(error){console.warn('Restauration caméra:',error);}
    this.screenStream?.getTracks().forEach(track=>track.stop());
    this.screenStream=null;this.screenSharing=false;
    const preview=document.getElementById('call-local-video');
    if(preview){preview.srcObject=this.localStream;preview.classList.remove('is-screen-preview');}
    const button=document.getElementById('btn-call-screen');
    button?.classList.remove('is-off');
    button?.setAttribute('aria-label','Partager l’écran');
    button?.setAttribute('title','Partager l’écran');
    this.updateText(this.pc?.connectionState==='connected'?'Connecté':'Connexion en cours…');
  },
  async playRemoteMedia(){
    const targets=[document.getElementById('call-remote-audio'),document.getElementById('call-remote-video')].filter(Boolean);
    const active=targets.find(el=>el.srcObject);
    if(!active)return false;
    try{
      await active.play();
      document.getElementById('btn-call-enable-audio')?.classList.add('hidden');
      return true;
    }catch(error){
      console.warn('Lecture audio/vidéo bloquée par le navigateur:',error);
      document.getElementById('btn-call-enable-audio')?.classList.remove('hidden');
      this.updateText('Touchez « Activer le son » pour entendre votre correspondant.');
      return false;
    }
  },
  toggleSpeaker(){
    const audio=document.getElementById('call-remote-audio');
    const video=document.getElementById('call-remote-video');
    const active=(this.callType==='video'?video:audio);
    if(active)active.muted=!active.muted;
    document.getElementById('btn-call-speaker')?.classList.toggle('is-off',!!active?.muted);
  },
  async rejectIncoming(){
    if(!this.incomingCall)return;
    await supabaseClient.from('calls').update({status:'rejected',ended_at:new Date().toISOString(),ended_by:this.userId}).eq('id',this.incomingCall.id);
    this.incomingCall=null;this.resetUI();
  },
  async endCall(remote){
    if(window.GroupCallsModule?.isActive){return window.GroupCallsModule.leave(!remote);}
    const call=this.currentCall||this.incomingCall;
    if(call){
      if(!remote){try{await this.sendSignal('hangup',{});}catch(_){}}
      const {data:leaveResult,error:leaveError}=await supabaseClient.rpc('leave_pulsechat_call',{p_call_id:call.id});
      if(leaveError)console.warn('Sortie de l’appel non confirmée côté serveur:',leaveError);
      else if(Number(leaveResult?.remaining)>0)this.updateText('Vous avez quitté l’appel.');
    }
    this.currentCall=null;this.incomingCall=null;this.resetUI();
  },
  resetUI(){
    this.stopDurationTimer();
    this.stopQualityMonitor();
    this.adaptiveVideoQuality=null;
    const quality=document.getElementById('call-quality-status');if(quality){quality.classList.add('hidden');quality.removeAttribute('data-quality');}
    this.screenStream?.getTracks().forEach(t=>t.stop());this.screenStream=null;this.screenSharing=false;
    this.pc?.close();this.pc=null;this.localStream?.getTracks().forEach(t=>t.stop());this.localStream=null;
    if(this.channel){supabaseClient.removeChannel(this.channel);this.channel=null;}
    this.queuedIce=[];this.pendingSignals=[];this.muted=false;this.cameraOff=false;this.incomingPeer=null;
    const screenButton=document.getElementById('btn-call-screen');screenButton?.classList.remove('is-off');screenButton?.setAttribute('aria-label','Partager l’écran');screenButton?.setAttribute('title','Partager l’écran');
    if(this.ringTimer){clearTimeout(this.ringTimer);this.ringTimer=null;}
    document.getElementById('call-modal')?.classList.add('hidden');
    document.getElementById('btn-call-enable-audio')?.classList.add('hidden');
    ['call-remote-video','call-local-video','call-remote-audio'].forEach(id=>{const el=document.getElementById(id);if(el)el.srcObject=null;});
    document.getElementById('call-video-stage')?.classList.add('hidden');
    document.getElementById('call-incoming-actions')?.classList.add('hidden');
  },
  mediaError(err){
    if(['NotAllowedError','PermissionDeniedError'].includes(err?.name))return 'Autorisez le micro et la caméra dans le navigateur, puis réessayez.';
    if(err?.name==='NotFoundError')return 'Aucun micro ou caméra compatible détecté.';
    return err?.message||'Impossible de démarrer cet appel.';
  },
  async cleanup(){await this.endCall(true);if(this.listener)await supabaseClient.removeChannel(this.listener);}
};
window.CallsModule=CallsModule;
