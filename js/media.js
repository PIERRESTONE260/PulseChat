/**
 * MODULE MULTIMÉDIA V2.2 :
 * - Audio façon Facebook Messenger (Pause/Reprendre, onde animée, Corbeille, Envoi direct)
 * - Émojis, Stickers & GIF avec mise en favoris des stickers/GIF reçus
 * - Aperçu photo / vidéo / document avec message légende avant envoi
 */

const MediaModule = {
    currentUserId: null,
    mediaRecorder: null,
    audioStream: null,
    audioChunks: [],
    audioTimerInterval: null,
    audioSeconds: 0,
    isAudioCancelled: false,
    audioVisualContext: null,
    audioVisualAnalyser: null,
    audioVisualSource: null,
    audioVisualFrame: null,

    userStickers: [],
    favoriteStickers: [],
    stickerLibraryFilter: 'all',
    // Collection officielle PulseChat — stickers 2026 (fichiers SVG servis avec l'application).
    builtInStickers2026: [
        ['year-2026.svg', 'Mon année 2026'],
        ['globe-connect.svg', 'Globe connecté'],
        ['chat-audio-bubbles.svg', 'Discussion audio'],
        ['audio-player.svg', 'Lecteur audio'],
        ['profile-card.svg', 'Profil'],
        ['calendar-to-pdf.svg', 'Calendrier vers PDF'],
        ['app-grid.svg', 'PulseChat connecté'],
        ['idea-notebook.svg', 'Carnet d’idées'],
        ['test-audio-phone.svg', 'Test audio'],
        ['waveform-headphones.svg', 'Ondes et casque'],
        ['album-sans-visage.svg', 'Album sans visage'],
        ['afro-rnb.svg', 'Afro-R&B'],
        ['power-elements.svg', 'Power Elements'],
        ['element-crystals.svg', 'Cristaux élémentaires'],
        ['power-elements-comic.svg', 'BD Power Elements'],
        ['video-editor.svg', 'Montage vidéo'],
        ['drawing-studio.svg', 'Studio de dessin']
    ].map(([file, label]) => ({
        url: `assets/stickers/2026/${file}`,
        label,
        source: '2026',
        isBuiltIn: true
    })),
    // Nouveaux stickers 2026 — Noël, vœux, amitié et créations ajoutées au dépôt.
    newStickers2026: [
        ['a-mes-potes-joyeux-noel.png', 'À mes potes : joyeux Noël'],
        ['bonne-annee-les-gars.png', 'Bonne année les gars'],
        ['bonne-annee-mes-potes.png', 'Bonne année mes potes'],
        ['entre-potes-noel.png', 'Noël entre potes'],
        ['joyeux-noel-mes-potes.png', 'Joyeux Noël mes potes'],
        ['merci-detre-la.png', 'Merci d’être là'],
        ['noel-entre-potes.png', 'Noël entre amis'],
        ['notre-amitie.png', 'Notre amitié'],
        ['nouvelle-annee-potes.png', 'Nouvelle année entre potes'],
        ['reussite-2027.png', 'Réussite 2027'],
        ['sante-paix-succes.png', 'Santé, paix et succès'],
        ['toujours-unis.png', 'Toujours unis'],
        ['1024a4543e0bea0e64f8d63bca8567fca8e999f84a8536a33e47f7379289935e.png', 'Sticker 2026 — création 01'],
        ['12660d8cece0ca28ad96c6147dc90786a3586e64a4a4a258f46a280ec8692105.png', 'Sticker 2026 — création 02'],
        ['149f8f403611ef8507d70dc87e59ef18a4bdf89ec539d8b9315ab7a2bbc8b708.png', 'Sticker 2026 — création 03'],
        ['311bbbfefe98b0c5ea3d612ea7332a58a27d47f685f9d93890f2a0faa8e7db1d.png', 'Sticker 2026 — création 04'],
        ['3bb2dc5c3a624f5702c34acf087f3fc4aa99f4cd83b30b3dd9553ee006b55cad.png', 'Sticker 2026 — création 05'],
        ['79e7b14db7d9388fc1d1d3797227a618102dae99c76984815b5515240feb3756.png', 'Sticker 2026 — création 06'],
        ['7bbed5c32629d0a82fb1a6b9cd8b2bc3a17a474e93aec1cd4437a619e9b8d9b2.png', 'Sticker 2026 — création 07'],
        ['c7f7cc47c300e94585b22d876f6f640a90cf2991924c27ce3856aa46dc975914.png', 'Sticker 2026 — création 08'],
        ['c8e208fff2f98463758509b5b98ec21b02419a341f29b9f055133241b32609ea.png', 'Sticker 2026 — création 09'],
        ['cc7f10326c17e7a01663e92e3886a8b7f0705640c5e64ef76fbf140e438d31ed.png', 'Sticker 2026 — création 10'],
        ['d6bdfc07a3a96b1dd44d9ff75720b92c03dc1862a6e36bf75418ba6cdfe3e5ee.png', 'Sticker 2026 — création 11'],
        ['dfbb63f2c416d430dca742063219679c07588c535191b2636ff7fe8d9e3320fa.png', 'Sticker 2026 — création 12']
    ].map(([file, label]) => ({
        url: `assets/stickers/2026/${file}`,
        label,
        source: '2026',
        isBuiltIn: true
    })),
    // Collection officielle PS JOHH — mêmes 12 stickers PNG que le pack WhatsApp.
    psJohhStickers: [
        ['ok.png', 'OK'],
        ['jecoute.png', 'J’écoute'],
        ['haha.png', 'Haha'],
        ['bonne-nuit.png', 'Bonne nuit'],
        ['salut.png', 'Salut !'],
        ['je-taime.png', 'Je t’aime ❤️'],
        ['dieu-merci.png', 'Dieu merci !'],
        ['je-reflechis.png', 'Je réfléchis…'],
        ['triste.png', 'Triste…'],
        ['courage.png', 'Courage !'],
        ['joyeux-anniversaire.png', 'Joyeux anniversaire !'],
        ['merci-beaucoup.png', 'Merci beaucoup !']
    ].map(([file, label]) => ({
        url: `assets/stickers/2026/${file}`,
        label,
        source: 'ps-johh',
        isBuiltIn: true
    })),
    favoriteGifs: [],
    gifLibraryFilter: 'all',
    gifSearchResults: [],
    gifSearchTimer: null,
    gifSearchRequestId: 0,
    createdGifBlob: null,
    createdGifPreviewUrl: null,
    gifFrames: [],
    userGifs: [],
    gifCreatorFile: null,
    gifCreatorBlob: null,
    gifCreatorPreviewUrl: null,
    pendingPreviewFile: null,
    pendingPreviewObjectUrl: null,
    pendingUploadPath: null,
    pendingAudioBlob: null,
    pendingAudioPath: null,
    audioUploadInProgress: false,

    commonEmojis: [
        '😀','😃','😄','😁','😆','😅','🤣','😂','🙂','🙃',
        '😉','😊','😇','🥰','😍','🤩','😘','😗','😚','😙',
        '🥲','😋','😛','😜','🤪','😝','🤑','🤗','🤭','🤫',
        '🤔','🤐','🤨','😐','😑','😶','😏','😒','🙄','😬',
        '🤥','😌','😔','😪','🤤','😴','😷','🤒','🤕','🤢',
        '🤮','🤧','🥵','🥶','🥴','😵','🤯','🤠','🥳','🥸',
        '😎','🤓','🧐','😕','😟','🙁','☹️','😮','😯','😲',
        '😳','🥺','😦','😧','😨','😰','😥','😢','😭','😱',
        '😖','😣','😞','😓','😩','😫','🥱','😤','😡','😠',
        '🤬','😈','👿','💀','☠️','💩','🤡','👹','👺','👻',
        '👽','👾','🤖','😺','😸','😹','😻','😼','😽','🙀',
        '😿','😾','🙈','🙉','🙊','👋','🤚','🖐️','✋','🖖',
        '👌','🤌','🤏','✌️','🤞','🤟','🤘','🤙','👈','👉',
        '👆','🖕','👇','☝️','👍','👎','✊','👊','🤛','🤜',
        '👏','🙌','👐','🤲','🤝','🙏','💪','❤️','🧡','💛',
        '💚','💙','💜','🖤','🤍','🤎','💔','❣️','💕','💞',
        '💓','💗','💖','💘','💝','🔥','✨','🎉','💯','✅',
        '❌','⚡','💬','🎵','📷','🚀','🐶','🐱','🦁','🐯',
        '🦊','🐻','🐼','🐨','🐸','🐵','🐔','🐧','🦅','🦉',
        '🦋','🐝','🐢','🐍','🦖','🦈','🐬','🐳','🐘','🦒'
    ],

    starterGifs: [
        { id: 'gif-1', title: 'Bravo', url: 'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif' },
        { id: 'gif-2', title: 'Validé', url: 'https://media.giphy.com/media/111ebonMs90YLu/giphy.gif' },
        { id: 'gif-3', title: 'Rire', url: 'https://media.giphy.com/media/ZqlvCTNHpqrio/giphy.gif' },
        { id: 'gif-4', title: 'Salut', url: 'https://media.giphy.com/media/3o7abB06u9bNzA8lu8/giphy.gif' }
    ],

    async init(userId) {
        this.currentUserId = userId;
        this.renderEmojisGrid();
        this.bindMessengerAudioEvents();
        this.bindMediaPreviewEvents();
        this.bindStickerStudioEvents();
        this.bindGifEvents();
        await Promise.all([
            this.loadUserStickers(),
            this.loadUserFavorites(),
            this.loadUserGifs()
        ]);
    },

    // =========================================================================
    // 1. PANNEAU ÉMOJIS
    // =========================================================================
    renderEmojisGrid() {
        const grid = document.getElementById('emojis-grid');
        if (!grid) return;
        grid.innerHTML = '';

        this.commonEmojis.forEach((emoji) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'emoji-item-btn';
            btn.textContent = emoji;
            btn.addEventListener('click', () => {
                const input = document.getElementById('message-input');
                input.value += emoji;
                input.dispatchEvent(new Event('input'));
                input.focus();
            });
            grid.appendChild(btn);
        });
    },

    // =========================================================================
    // 2. APERÇU PHOTO / VIDÉO / DOCUMENT AVEC LÉGENDE AVANT ENVOI
    // =========================================================================
    bindMediaPreviewEvents() {
        const fileInputs = [
            document.getElementById('chat-gallery-input'),
            document.getElementById('chat-camera-input'),
            document.getElementById('chat-doc-input'),
            document.getElementById('chat-quick-photo-input')
        ];

        fileInputs.forEach((inp) => {
            if (!inp) return;
            inp.addEventListener('change', (e) => {
                const file = e.target.files?.[0];
                if (file) {
                    document.getElementById('attachment-drawer')?.classList.add('hidden');
                    this.openFilePreviewModal(file);
                    inp.value = '';
                }
            });
        });

        document.getElementById('btn-confirm-send-media')?.addEventListener('click', async () => {
            await this.confirmAndSendPreviewFile();
        });

        document.getElementById('media-caption-input')?.addEventListener('keydown', async (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                await this.confirmAndSendPreviewFile();
            }
        });

        const previewModal = document.getElementById('modal-media-preview');
        previewModal?.querySelectorAll('.modal-close').forEach((btn) => {
            btn.addEventListener('click', () => this.resetFilePreviewModal());
        });
        previewModal?.addEventListener('click', (e) => {
            if (e.target === previewModal) {
                this.resetFilePreviewModal();
            }
        });
    },

    resetFilePreviewModal() {
        const vidEl = document.getElementById('preview-stage-video');
        const imgEl = document.getElementById('preview-stage-img');
        const captionInput = document.getElementById('media-caption-input');
        if (vidEl) {
            vidEl.pause();
            vidEl.removeAttribute('src');
            vidEl.load();
        }
        if (imgEl) {
            imgEl.removeAttribute('src');
        }
        if (captionInput) {
            captionInput.value = '';
        }
        if (this.pendingPreviewObjectUrl) {
            URL.revokeObjectURL(this.pendingPreviewObjectUrl);
            this.pendingPreviewObjectUrl = null;
        }
        this.pendingPreviewFile = null;
        this.pendingUploadPath = null;
    },

    _detectMessageMediaType(file) {
        const mime = (file.type || '').toLowerCase();
        const ext = (file.name.split('.').pop() || '').toLowerCase();

        if (mime.startsWith('image/') || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg'].includes(ext)) {
            return 'image';
        }
        if (mime.startsWith('video/') || ['mp4', 'webm', 'mov', 'avi', 'mkv', '3gp', 'm4v'].includes(ext)) {
            return 'video';
        }
        return 'file';
    },

    openFilePreviewModal(file) {
        const maxBytes = 200 * 1024 * 1024; // Limite applicative cible : 200 Mo (selon configuration Supabase)
        if (file.size > maxBytes) {
            alert('Le fichier dépasse la limite de 200 Mo.');
            return;
        }

        this.resetFilePreviewModal();
        this.pendingPreviewFile = file;
        this.pendingUploadPath = null;

        const imgEl = document.getElementById('preview-stage-img');
        const vidEl = document.getElementById('preview-stage-video');
        const docEl = document.getElementById('preview-stage-doc');
        const captionInput = document.getElementById('media-caption-input');

        imgEl.classList.add('hidden');
        vidEl.classList.add('hidden');
        docEl.classList.add('hidden');
        captionInput.value = document.getElementById('message-input').value.trim();

        const detectedType = this._detectMessageMediaType(file);

        if (detectedType === 'image') {
            this.pendingPreviewObjectUrl = URL.createObjectURL(file);
            imgEl.src = this.pendingPreviewObjectUrl;
            imgEl.classList.remove('hidden');
        } else if (detectedType === 'video') {
            this.pendingPreviewObjectUrl = URL.createObjectURL(file);
            vidEl.src = this.pendingPreviewObjectUrl;
            vidEl.classList.remove('hidden');
        } else {
            const sizeKb = file.size < 1024 * 1024
                ? `${Math.max(1, Math.round(file.size / 1024))} Ko`
                : `${(file.size / (1024 * 1024)).toFixed(1)} Mo`;
            document.getElementById('preview-doc-name').textContent = `${file.name} (${sizeKb})`;
            docEl.classList.remove('hidden');
        }

        document.getElementById('modal-media-preview').classList.remove('hidden');
        captionInput.focus();
    },

    async confirmAndSendPreviewFile() {
        if (!this.pendingPreviewFile || !MessagesModule.activeConversationId) return;
        if (this.mediaUploadInProgress) return;

        const file = this.pendingPreviewFile;
        const caption = document.getElementById('media-caption-input').value.trim();
        const confirmBtn = document.getElementById('btn-confirm-send-media');
        const originalBtnText = confirmBtn.textContent;
        const progressWrap = document.getElementById('media-upload-progress');
        const progressBar = document.getElementById('media-upload-progress-bar');
        const progressPercent = document.getElementById('media-upload-percent');
        const progressStatus = document.getElementById('media-upload-status');
        const progressDetail = document.getElementById('media-upload-detail');

        this.mediaUploadInProgress = true;
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Envoi…';
        progressWrap?.classList.remove('hidden');
        if (progressBar) progressBar.value = 0;
        if (progressPercent) progressPercent.textContent = '0%';
        if (progressStatus) progressStatus.textContent = 'Préparation du fichier…';
        if (progressDetail) progressDetail.textContent = 'Le transfert peut reprendre après une interruption réseau.';

        try {
            const rawExt = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
            const msgType = this._detectMessageMediaType(file);
            const folder = msgType === 'video' ? 'videos' : msgType === 'file' ? 'docs' : 'images';
            // Garder le même chemin entre les tentatives : TUS peut ainsi retrouver
            // la session interrompue au lieu de créer un nouvel objet à chaque retry.
            if (!this.pendingUploadPath) {
                this.pendingUploadPath = `${this.currentUserId}/${folder}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${rawExt}`;
            }
            const path = this.pendingUploadPath;

            const { data: sessionData, error: sessionError } = await supabaseClient.auth.getSession();
            if (sessionError || !sessionData?.session?.access_token) throw sessionError || new Error('Session expirée. Reconnectez-vous.');
            if (!window.tus || !window.tus.Upload) throw new Error('Le module de transfert reprenable est indisponible.');
            await new Promise((resolve, reject) => {
                const upload = new window.tus.Upload(file, {
                    endpoint: SUPABASE_URL + '/storage/v1/upload/resumable',
                    retryDelays: [0, 1000, 3000, 5000, 10000],
                    chunkSize: 6 * 1024 * 1024,
                    headers: { authorization: 'Bearer ' + sessionData.session.access_token, apikey: SUPABASE_ANON_KEY, 'x-upsert': 'false' },
                    metadata: { bucketName: 'chat-media', objectName: path, contentType: file.type || 'application/octet-stream', cacheControl: '3600' },
                    onError: reject,
                    onProgress: (sent, total) => {
                        const percent = total > 0 ? Math.min(100, Math.round(sent / total * 100)) : 0;
                        confirmBtn.textContent = 'Envoi ' + percent + '%';
                        if (progressBar) progressBar.value = percent;
                        if (progressPercent) progressPercent.textContent = percent + '%';
                        if (progressStatus) progressStatus.textContent = percent >= 100 ? 'Finalisation du transfert…' : 'Envoi du fichier…';
                        if (progressDetail) {
                            const formatSize = (bytes) => bytes >= 1024 * 1024 * 1024 ? (bytes / 1073741824).toFixed(2) + ' Go' : (bytes / 1048576).toFixed(1) + ' Mo';
                            progressDetail.textContent = formatSize(sent) + ' sur ' + formatSize(total);
                        }
                    },
                    onSuccess: resolve
                });
                upload.findPreviousUploads().then((previous) => {
                    if (previous.length) upload.resumeFromPreviousUpload(previous[0]);
                    upload.start();
                }).catch(reject);
            });

            const { data: pub } = supabaseClient.storage
                .from('chat-media')
                .getPublicUrl(path);

            await MessagesModule.sendMediaMessage({
                type: msgType,
                mediaUrl: pub.publicUrl,
                caption,
                meta: {
                    name: file.name,
                    size: file.size,
                    mime: file.type || 'application/octet-stream'
                }
            });

            const mainInput = document.getElementById('message-input');
            mainInput.value = '';
            mainInput.dispatchEvent(new Event('input'));

            this.resetFilePreviewModal();
            document.getElementById('modal-media-preview').classList.add('hidden');
        } catch (err) {
            console.error('Erreur envoi fichier :', err);
            const message = String(err?.message || '');
            const status = Number(err?.originalResponse?.getStatus?.() || err?.status || 0);
            let reason = 'Vérifiez votre connexion et réessayez : le transfert pourra reprendre si la session TUS est encore valide.';
            if (status === 413 || /payload too large|file size|maximum.*size/i.test(message)) {
                reason = 'Le fichier dépasse la limite autorisée par le projet ou le bucket chat-media.';
            } else if (status === 401 || status === 403) {
                reason = 'Accès refusé ou session expirée. Reconnectez-vous puis réessayez.';
            } else if (status === 402 || /quota|storage.*limit/i.test(message)) {
                reason = 'La limite de stockage du projet Supabase semble atteinte.';
            }
            if (progressStatus) progressStatus.textContent = 'Échec du transfert';
            if (progressDetail) progressDetail.textContent = reason;
            alert(`Impossible d'envoyer le fichier. ${reason}`);
        } finally {
            this.mediaUploadInProgress = false;
            confirmBtn.disabled = false;
            confirmBtn.textContent = originalBtnText;
        }
    },

    // =========================================================================
    // 3. AUDIO FAÇON FACEBOOK MESSENGER (PAUSE/REPRISE + ONDE + ENVOI DIRECT)
    // =========================================================================
    bindMessengerAudioEvents() {
        const recordBtn = document.getElementById('btn-record-audio');
        const cancelBtn = document.getElementById('btn-cancel-audio');
        const pauseResumeBtn = document.getElementById('btn-pause-resume-audio');
        const sendAudioBtn = document.getElementById('btn-send-audio');

        if (!recordBtn) return;

        recordBtn.addEventListener('click', () => this.startMessengerRecording());
        cancelBtn.addEventListener('click', () => this.cancelMessengerRecording());
        pauseResumeBtn.addEventListener('click', () => this.togglePauseMessengerRecording());
        sendAudioBtn.addEventListener('click', () => this.finishAndSendMessengerAudio());
    },

    async startMessengerRecording() {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            alert("L'enregistrement vocal n'est pas supporté par ce navigateur.");
            return;
        }

        try {
            this.audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
                ? 'audio/webm;codecs=opus'
                : 'audio/webm';

            this.mediaRecorder = new MediaRecorder(this.audioStream, { mimeType });
            this.audioChunks = [];
            this.audioSeconds = 0;
            this.isAudioCancelled = false;

            this.mediaRecorder.ondataavailable = (e) => {
                if (e.data && e.data.size > 0) this.audioChunks.push(e.data);
            };

            this.mediaRecorder.onstop = async () => {
                await this.releaseAudioWaveform();
                this.audioStream?.getTracks().forEach((t) => t.stop());
                this.audioStream = null;
                clearInterval(this.audioTimerInterval);

                if (this.isAudioCancelled || this.audioChunks.length === 0) {
                    this.resetMessengerAudioUI();
                    return;
                }

                const blob = new Blob(this.audioChunks, { type: 'audio/webm' });
                this.pendingAudioBlob = blob;
                await this.uploadAndSendAudioBlob(blob);
                this.resetMessengerAudioUI();
            };

            this.mediaRecorder.start(250);

            document.getElementById('chat-footer-bar').classList.add('hidden');
            document.getElementById('messenger-audio-bar').classList.remove('hidden');
            document.getElementById('audio-waveform').classList.add('recording');
            document.getElementById('icon-audio-pause').classList.remove('hidden');
            document.getElementById('icon-audio-play').classList.add('hidden');
            document.getElementById('audio-timer').textContent = '0:00';

            this.startAudioTimer();
            this.startAudioWaveform();
        } catch (err) {
            alert("Autorisez l'accès au microphone pour envoyer un message vocal.");
        }
    },

    async startAudioWaveform() {
        const bars = document.querySelectorAll('#audio-recording-bars span');
        if (!bars.length || this.mediaRecorder?.state !== 'recording') return;

        try {
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (!AudioContextClass || !this.audioStream) return;

            if (!this.audioVisualContext) {
                this.audioVisualContext = new AudioContextClass();
                this.audioVisualAnalyser = this.audioVisualContext.createAnalyser();
                this.audioVisualAnalyser.fftSize = 256;
                this.audioVisualAnalyser.smoothingTimeConstant = 0.82;
                this.audioVisualSource = this.audioVisualContext.createMediaStreamSource(this.audioStream);
                this.audioVisualSource.connect(this.audioVisualAnalyser);
            }

            if (this.audioVisualContext.state === 'suspended') {
                await this.audioVisualContext.resume();
            }

            this.stopAudioWaveform(false);
            const bins = new Uint8Array(this.audioVisualAnalyser.frequencyBinCount);
            const renderFrame = () => {
                if (this.mediaRecorder?.state !== 'recording' || !this.audioVisualAnalyser) return;
                this.audioVisualAnalyser.getByteFrequencyData(bins);
                const count = bars.length;
                const usableBins = Math.max(1, Math.floor(bins.length * 0.82));

                bars.forEach((bar, index) => {
                    const from = Math.floor((index / count) * usableBins);
                    const to = Math.max(from + 1, Math.floor(((index + 1) / count) * usableBins));
                    let peak = 0;
                    for (let bin = from; bin < to; bin += 1) peak = Math.max(peak, bins[bin] || 0);
                    const normalized = peak / 255;
                    const height = Math.max(7, Math.min(100, 7 + Math.pow(normalized, 0.72) * 93));
                    bar.style.setProperty('--live-bar-height', `${height.toFixed(1)}%`);
                    bar.classList.toggle('active', normalized > 0.035);
                });

                this.audioVisualFrame = window.requestAnimationFrame(renderFrame);
            };
            this.audioVisualFrame = window.requestAnimationFrame(renderFrame);
        } catch (error) {
            console.info('Visualisation audio en direct indisponible :', error.message);
        }
    },

    stopAudioWaveform(resetBars = false) {
        if (this.audioVisualFrame !== null) {
            window.cancelAnimationFrame(this.audioVisualFrame);
            this.audioVisualFrame = null;
        }
        if (resetBars) {
            document.querySelectorAll('#audio-recording-bars span').forEach((bar) => {
                bar.style.removeProperty('--live-bar-height');
                bar.classList.remove('active');
            });
        }
    },

    async releaseAudioWaveform() {
        this.stopAudioWaveform(true);
        try {
            this.audioVisualSource?.disconnect();
        } catch (_) {}
        this.audioVisualSource = null;
        this.audioVisualAnalyser = null;
        if (this.audioVisualContext) {
            const context = this.audioVisualContext;
            this.audioVisualContext = null;
            try {
                await context.close();
            } catch (_) {}
        }
    },

    startAudioTimer() {
        clearInterval(this.audioTimerInterval);
        this.audioTimerInterval = setInterval(() => {
            if (this.mediaRecorder?.state === 'recording') {
                this.audioSeconds += 1;
                const hours = Math.floor(this.audioSeconds / 3600);
                const mins = Math.floor((this.audioSeconds % 3600) / 60);
                const secs = String(this.audioSeconds % 60).padStart(2, '0');
                const timeLabel = hours > 0
                    ? `${hours}:${String(mins).padStart(2, '0')}:${secs}`
                    : `${mins}:${secs}`;
                document.getElementById('audio-timer').textContent = timeLabel;
            }
        }, 1000);
    },

    togglePauseMessengerRecording() {
        if (!this.mediaRecorder) return;
        const waveEl = document.getElementById('audio-waveform');
        const pauseIcon = document.getElementById('icon-audio-pause');
        const playIcon = document.getElementById('icon-audio-play');

        if (this.mediaRecorder.state === 'recording') {
            this.mediaRecorder.pause();
            this.stopAudioWaveform(false);
            waveEl.classList.remove('recording');
            pauseIcon.classList.add('hidden');
            playIcon.classList.remove('hidden');
        } else if (this.mediaRecorder.state === 'paused') {
            this.mediaRecorder.resume();
            this.startAudioWaveform();
            waveEl.classList.add('recording');
            pauseIcon.classList.remove('hidden');
            playIcon.classList.add('hidden');
        }
    },

    cancelMessengerRecording() {
        this.isAudioCancelled = true;
        if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
            this.mediaRecorder.stop();
        } else {
            this.resetMessengerAudioUI();
        }
    },

    finishAndSendMessengerAudio() {
        this.isAudioCancelled = false;
        if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
            this.mediaRecorder.stop();
        }
    },

    resetMessengerAudioUI() {
        clearInterval(this.audioTimerInterval);
        this.releaseAudioWaveform();
        document.getElementById('messenger-audio-bar')?.classList.add('hidden');
        document.getElementById('chat-footer-bar')?.classList.remove('hidden');
        document.getElementById('audio-waveform')?.classList.remove('recording');
        const retry = document.getElementById('btn-retry-audio-upload');
        if (!this.pendingAudioBlob) retry?.classList.add('hidden');
    },

    async uploadAndSendAudioBlob(blob) {
        if (!MessagesModule.activeConversationId || !blob || this.audioUploadInProgress) return;
        this.audioUploadInProgress = true;
        const sendBtn = document.getElementById('btn-send-audio');
        const statusEl = document.getElementById('audio-upload-status');
        const progressEl = document.getElementById('audio-upload-progress');
        const percentEl = document.getElementById('audio-upload-percent');
        if (!this.pendingAudioPath) this.pendingAudioPath = `${this.currentUserId}/voice_${Date.now()}_${Math.random().toString(36).slice(2,8)}.webm`;
        const path = this.pendingAudioPath;
        if (sendBtn) sendBtn.disabled = true;
        statusEl?.classList.remove('hidden');
        if (statusEl) statusEl.textContent = 'Préparation du vocal…';
        if (progressEl) progressEl.value = 0;
        if (percentEl) percentEl.textContent = '0%';
        try {
            const { data: sessionData, error: sessionError } = await supabaseClient.auth.getSession();
            if (sessionError || !sessionData?.session?.access_token) throw sessionError || new Error('Session expirée.');
            if (!window.tus?.Upload) throw new Error('Transfert reprenable indisponible.');
            await new Promise((resolve, reject) => {
                const upload = new window.tus.Upload(blob, {
                    endpoint: SUPABASE_URL + '/storage/v1/upload/resumable',
                    retryDelays: [0, 1000, 3000, 5000, 10000],
                    chunkSize: 6 * 1024 * 1024,
                    headers: { authorization: 'Bearer ' + sessionData.session.access_token, apikey: SUPABASE_ANON_KEY, 'x-upsert': 'false' },
                    metadata: { bucketName: 'chat-media', objectName: path, contentType: 'audio/webm', cacheControl: '3600' },
                    onError: reject,
                    onProgress: (sent, total) => {
                        const percent = total ? Math.min(100, Math.round(sent / total * 100)) : 0;
                        if (progressEl) progressEl.value = percent;
                        if (percentEl) percentEl.textContent = percent + '%';
                        if (statusEl) statusEl.textContent = percent >= 100 ? 'Finalisation…' : 'Envoi du vocal…';
                    },
                    onSuccess: resolve
                });
                upload.findPreviousUploads().then(previous => {
                    if (previous.length) upload.resumeFromPreviousUpload(previous[0]);
                    upload.start();
                }).catch(reject);
            });
            const { data: pub } = supabaseClient.storage.from('chat-media').getPublicUrl(path);
            await MessagesModule.sendMediaMessage({ type: 'audio', mediaUrl: pub.publicUrl, meta: { duration: this.audioSeconds } });
            this.pendingAudioBlob = null;
            this.pendingAudioPath = null;
            statusEl?.classList.add('hidden');
        } catch (error) {
            console.error('Erreur envoi vocal :', error);
            if (statusEl) statusEl.textContent = 'Échec. Appuie sur Réessayer pour conserver ton vocal.';
            let retry = document.getElementById('btn-retry-audio-upload');
            if (!retry) {
                retry = document.createElement('button');
                retry.type = 'button';
                retry.id = 'btn-retry-audio-upload';
                retry.className = 'audio-upload-retry';
                retry.textContent = 'Réessayer';
                statusEl?.after(retry);
                retry.addEventListener('click', () => this.uploadAndSendAudioBlob(this.pendingAudioBlob));
            }
            retry.classList.remove('hidden');
        } finally {
            this.audioUploadInProgress = false;
            if (sendBtn) sendBtn.disabled = false;
        }
    },

    // =========================================================================
    // 4. FAVORIS STICKERS & GIF (AJOUT DEPUIS LES MESSAGES REÇUS)
    // =========================================================================
    async loadUserFavorites() {
        const { data, error } = await supabaseClient
            .from('user_favorites')
            .select('*')
            .eq('user_id', this.currentUserId)
            .order('created_at', { ascending: false });

        if (!error && data) {
            this.favoriteStickers = data.filter((f) => f.item_type === 'sticker');
            this.favoriteGifs = data.filter((f) => f.item_type === 'gif');
            this.renderStickersGrid();
            this.renderGifList();
        }
    },

    async removeFromFavorites(favoriteId) {
        if (!favoriteId || !this.currentUserId) return false;

        const { error } = await supabaseClient
            .from('user_favorites')
            .delete()
            .eq('id', favoriteId)
            .eq('user_id', this.currentUserId);

        if (error) {
            console.error('Suppression du favori :', error);
            alert('Impossible de supprimer ce favori. Réessaie.');
            return false;
        }

        await this.loadUserFavorites();
        return true;
    },

    async addToFavorites(itemType, mediaUrl, label = '') {
        const { data, error } = await supabaseClient
            .from('user_favorites')
            .upsert(
                {
                    user_id: this.currentUserId,
                    item_type: itemType,
                    media_url: mediaUrl,
                    label
                },
                { onConflict: 'user_id,item_type,media_url' }
            )
            .select()
            .single();

        if (!error && data) {
            await this.loadUserFavorites();
            return true;
        }
        return false;
    },

    // =========================================================================
    // 5. STICKERS PERSONNALISÉS & CRÉATEUR
    // =========================================================================
    bindStickerStudioEvents() {
        const openStudioBtn = document.getElementById('btn-open-sticker-creator');
        const fileInput = document.getElementById('sticker-source-input');
        const textInput = document.getElementById('sticker-caption-input');
        const borderToggle = document.getElementById('sticker-white-border');
        const saveBtn = document.getElementById('btn-save-sticker');
        const searchInput = document.getElementById('sticker-search-input');
        const filterButtons = document.querySelectorAll('[data-sticker-filter]');

        if (searchInput && !searchInput.dataset.bound) {
            searchInput.dataset.bound = 'true';
            searchInput.addEventListener('input', () => this.renderStickersGrid());
        }

        filterButtons.forEach((button) => {
            if (button.dataset.bound) return;
            button.dataset.bound = 'true';
            button.addEventListener('click', () => {
                this.stickerLibraryFilter = button.dataset.stickerFilter || 'all';
                filterButtons.forEach((item) => {
                    const active = item === button;
                    item.classList.toggle('active', active);
                    item.setAttribute('aria-pressed', String(active));
                });
                this.renderStickersGrid();
            });
        });

        if (!openStudioBtn) return;

        openStudioBtn.addEventListener('click', () => {
            document.getElementById('expression-picker').classList.add('hidden');
            document.getElementById('modal-sticker-creator').classList.remove('hidden');
        });

        fileInput.addEventListener('change', (e) => {
            const file = e.target.files?.[0];
            if (!file) return;

            const reader = new FileReader();
            reader.onload = (ev) => {
                const img = new Image();
                img.onload = () => {
                    this._stickerSourceImg = img;
                    this.renderStickerPreview();
                };
                img.src = ev.target.result;
            };
            reader.readAsDataURL(file);
        });

        textInput.addEventListener('input', () => this.renderStickerPreview());
        borderToggle.addEventListener('change', () => this.renderStickerPreview());
        saveBtn.addEventListener('click', () => this.saveCustomSticker());
    },

    renderStickerPreview() {
        const canvas = document.getElementById('sticker-canvas');
        if (!canvas || !this._stickerSourceImg) return;

        const ctx = canvas.getContext('2d');
        const size = 300;
        canvas.width = size;
        canvas.height = size;
        ctx.clearRect(0, 0, size, size);

        const withBorder = document.getElementById('sticker-white-border').checked;
        const caption = document.getElementById('sticker-caption-input').value.trim();
        const pad = withBorder ? 22 : 8;
        const boxSize = size - pad * 2;

        ctx.save();
        this._roundRectPath(ctx, pad, pad, boxSize, boxSize, 36);
        ctx.clip();

        const img = this._stickerSourceImg;
        const scale = Math.max(boxSize / img.width, boxSize / img.height);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        ctx.drawImage(img, pad + (boxSize - drawW) / 2, pad + (boxSize - drawH) / 2, drawW, drawH);
        ctx.restore();

        if (withBorder) {
            ctx.save();
            this._roundRectPath(ctx, pad, pad, boxSize, boxSize, 36);
            ctx.lineWidth = 10;
            ctx.strokeStyle = '#ffffff';
            ctx.stroke();
            ctx.restore();
        }

        if (caption) {
            ctx.save();
            ctx.font = 'bold 26px sans-serif';
            ctx.textAlign = 'center';
            ctx.lineWidth = 6;
            ctx.strokeStyle = '#0f172a';
            ctx.fillStyle = '#ffffff';
            ctx.strokeText(caption, size / 2, size - pad - 18);
            ctx.fillText(caption, size / 2, size - pad - 18);
            ctx.restore();
        }
    },

    _roundRectPath(ctx, x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    },

    async saveCustomSticker() {
        const canvas = document.getElementById('sticker-canvas');
        if (!this._stickerSourceImg) {
            alert("Choisissez d'abord une image pour créer votre sticker.");
            return;
        }

        const label = document.getElementById('sticker-caption-input').value.trim() || 'Mon sticker';
        const saveBtn = document.getElementById('btn-save-sticker');
        saveBtn.disabled = true;

        try {
            const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png', 0.92));
            const path = `${this.currentUserId}/sticker_${Date.now()}.png`;

            const { error: upErr } = await supabaseClient.storage
                .from('chat-media')
                .upload(path, blob, { contentType: 'image/png' });

            if (upErr) throw upErr;

            const { data: pub } = supabaseClient.storage
                .from('chat-media')
                .getPublicUrl(path);

            const { data: inserted, error: dbErr } = await supabaseClient
                .from('user_stickers')
                .insert({ owner_id: this.currentUserId, label, image_url: pub.publicUrl })
                .select()
                .single();

            if (dbErr) throw dbErr;

            this.userStickers.unshift(inserted);
            this.renderStickersGrid();

            if (MessagesModule.activeConversationId) {
                await MessagesModule.sendMediaMessage({
                    type: 'sticker',
                    mediaUrl: inserted.image_url,
                    meta: { label }
                });
            }

            document.getElementById('modal-sticker-creator').classList.add('hidden');
            document.getElementById('sticker-caption-input').value = '';
            this._stickerSourceImg = null;
        } catch (err) {
            alert("Impossible d'enregistrer le sticker.");
        } finally {
            saveBtn.disabled = false;
        }
    },

    async deleteOwnSticker(stickerId, imageUrl) {
        if (!stickerId || !this.currentUserId) return false;
        if (!confirm('Supprimer définitivement ce sticker personnel ?')) return false;

        const { error } = await supabaseClient
            .from('user_stickers')
            .delete()
            .eq('id', stickerId)
            .eq('owner_id', this.currentUserId);

        if (error) {
            console.error('Suppression du sticker personnel :', error);
            alert('Impossible de supprimer ce sticker. Réessaie.');
            return false;
        }

        this.userStickers = this.userStickers.filter((sticker) => sticker.id !== stickerId);

        // Nettoyage du fichier associé, uniquement dans le dossier de l'utilisateur.
        try {
            const marker = '/chat-media/';
            const url = new URL(imageUrl);
            const markerIndex = url.pathname.indexOf(marker);
            if (markerIndex !== -1) {
                const storagePath = decodeURIComponent(url.pathname.slice(markerIndex + marker.length));
                if (storagePath.startsWith(`${this.currentUserId}/`)) {
                    const { error: storageError } = await supabaseClient.storage
                        .from('chat-media')
                        .remove([storagePath]);
                    if (storageError) console.warn('Nettoyage du fichier sticker :', storageError);
                }
            }
        } catch (cleanupError) {
            console.warn('Nettoyage du fichier sticker impossible :', cleanupError);
        }

        this.renderStickersGrid();
        return true;
    },

    async loadUserStickers() {
        const { data, error } = await supabaseClient
            .from('user_stickers')
            .select('*')
            .eq('owner_id', this.currentUserId)
            .order('created_at', { ascending: false });

        if (!error && data) {
            this.userStickers = data;
            this.renderStickersGrid();
        }
    },

    renderStickersGrid() {
        const grid = document.getElementById('stickers-grid');
        if (!grid) return;

        grid.innerHTML = '';

        const searchInput = document.getElementById('sticker-search-input');
        const query = (searchInput?.value || '').trim().toLocaleLowerCase('fr');
        const filter = this.stickerLibraryFilter || 'all';
        const sources = [];

        if (filter === 'all' || filter === '2026') {
            this.builtInStickers2026.forEach((sticker) => sources.push(sticker));
            this.newStickers2026.forEach((sticker) => sources.push(sticker));
        }

        if (filter === 'all' || filter === 'psjohh') {
            this.psJohhStickers.forEach((sticker) => sources.push(sticker));
        }

        if (filter === 'all' || filter === 'mine') {
            this.userStickers.forEach((st) => {
                sources.push({
                    id: st.id,
                    url: st.image_url,
                    label: st.label || 'Mon sticker',
                    source: 'mine'
                });
            });
        }

        if (filter === 'all' || filter === 'favorites') {
            this.favoriteStickers.forEach((fav) => {
                sources.push({
                    url: fav.media_url,
                    label: fav.label || 'Favori',
                    source: 'favorites',
                    favoriteId: fav.id
                });
            });
        }

        const seenUrls = new Set();
        const filtered = sources.filter((item) => {
            if (!item.url || seenUrls.has(item.url)) return false;
            seenUrls.add(item.url);
            return !query || item.label.toLocaleLowerCase('fr').includes(query);
        });

        if (filtered.length === 0) {
            const hasAnyInCategory = sources.length > 0;
            const emptyMessage = !hasAnyInCategory
                ? (filter === 'mine'
                    ? 'Vous n’avez pas encore créé de sticker.'
                    : filter === 'favorites'
                        ? 'Vous n’avez pas encore de stickers favoris.'
                        : filter === '2026'
                            ? 'La collection 2026 est momentanément indisponible.'
                            : 'Aucun sticker. Créez le vôtre ou ajoutez un sticker reçu en favori.')
                : 'Aucun sticker ne correspond à votre recherche.';
            const empty = document.createElement('p');
            empty.className = 'picker-empty';
            empty.textContent = emptyMessage;
            grid.appendChild(empty);
            return;
        }

        filtered.forEach((item) => {
            const tile = document.createElement('div');
            tile.className = 'media-favorite-tile';
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'media-tile-btn';
            btn.title = item.label;
            const img = document.createElement('img');
            img.src = item.url;
            img.alt = item.label;
            img.loading = 'lazy';
            btn.appendChild(img);

            btn.addEventListener('click', async () => {
                document.getElementById('expression-picker').classList.add('hidden');
                await MessagesModule.sendMediaMessage({
                    type: 'sticker',
                    mediaUrl: item.url,
                    meta: { label: item.label }
                });
            });
            tile.appendChild(btn);

            if (item.source === 'mine' && item.id) {
                const removeBtn = document.createElement('button');
                removeBtn.type = 'button';
                removeBtn.className = 'media-favorite-remove';
                removeBtn.textContent = '×';
                removeBtn.title = 'Supprimer mon sticker';
                removeBtn.setAttribute('aria-label', 'Supprimer ce sticker personnel');
                removeBtn.addEventListener('click', async (event) => {
                    event.stopPropagation();
                    await this.deleteOwnSticker(item.id, item.url);
                });
                tile.appendChild(removeBtn);
            }

            if (item.favoriteId) {
                const removeBtn = document.createElement('button');
                removeBtn.type = 'button';
                removeBtn.className = 'media-favorite-remove';
                removeBtn.textContent = '×';
                removeBtn.title = 'Retirer des favoris';
                removeBtn.setAttribute('aria-label', 'Retirer ce sticker des favoris');
                removeBtn.addEventListener('click', async (event) => {
                    event.stopPropagation();
                    await this.removeFromFavorites(item.favoriteId);
                });
                tile.appendChild(removeBtn);
            }

            grid.appendChild(tile);
        });
    },

    // =========================================================================
    // 6. GIF (BIBLIOTHÈQUE + FAVORIS + CRÉATEUR)
    // =========================================================================
    bindGifEvents() {
        const filterButtons = document.querySelectorAll('[data-gif-filter]');
        filterButtons.forEach((button) => {
            button.addEventListener('click', () => {
                this.gifLibraryFilter = button.dataset.gifFilter || 'all';
                filterButtons.forEach((item) => {
                    const active = item === button;
                    item.classList.toggle('active', active);
                    item.setAttribute('aria-pressed', String(active));
                });
                this.renderGifList();
            });
        });

        // Recherche de vrais GIF via une Edge Function : la clé GIPHY reste côté serveur.
        const input = document.getElementById('gif-search-input');
        if (input && !input.dataset.bound) {
            input.dataset.bound = 'true';
            input.addEventListener('input', () => {
                clearTimeout(this.gifSearchTimer);
                const query = input.value.trim();
                if (query.length < 2) {
                    this.gifSearchRequestId++;
                    this.gifSearchResults = [];
                    this.setGifSearchStatus(query ? 'Tape au moins 2 caractères.' : '');
                    this.renderGifList();
                    return;
                }
                this.setGifSearchStatus('Recherche…');
                this.gifSearchTimer = setTimeout(() => this.searchGifs(query), 450);
            });
        }
        this.renderGifList();
        this.ensureGifCreator();
    },

    ensureGifCreator() {
        if (document.getElementById('modal-gif-creator')) return;
        const modal = document.createElement('div');
        modal.id = 'modal-gif-creator';
        modal.className = 'modal-backdrop hidden';
        modal.innerHTML = `
            <div class="modal-card gif-creator-card" role="dialog" aria-modal="true" aria-labelledby="gif-creator-title">
                <div class="modal-header">
                    <h3 id="gif-creator-title">Créer mon GIF</h3>
                    <button type="button" class="modal-close" data-gif-close aria-label="Fermer">&times;</button>
                </div>
                <div class="modal-body stacked-form">
                    <p class="settings-sub">Choisis une photo : PulseChat lui ajoutera une animation en boucle.</p>
                    <label class="btn-secondary-sm gif-source-label">Choisir une image
                        <input id="gif-source-input" type="file" accept="image/*,.gif" hidden>
                    </label>
                    <input id="gif-title-input" type="text" maxlength="60" placeholder="Nom de mon GIF">
                    <div class="gif-creator-preview"><img id="gif-creator-preview" alt="Aperçu de mon GIF" class="hidden"><p id="gif-creator-hint">L'aperçu apparaîtra ici.</p></div>
                    <div class="settings-actions">
                        <button type="button" class="btn-secondary-sm" id="btn-generate-gif">Créer l'animation</button>
                        <button type="button" class="btn-primary-sm" id="btn-save-gif" disabled>Enregistrer</button>
                    </div>
                    <p id="gif-creator-status" class="settings-sub" role="status"></p>
                </div>
            </div>`;
        document.body.appendChild(modal);
        modal.querySelector('[data-gif-close]').addEventListener('click', () => this.closeGifCreator());
        modal.addEventListener('click', (event) => { if (event.target === modal) this.closeGifCreator(); });
        modal.querySelector('#gif-source-input').addEventListener('change', (event) => {
            this.gifCreatorFile = event.target.files?.[0] || null;
            this.gifCreatorBlob = null;
            modal.querySelector('#btn-save-gif').disabled = true;
            modal.querySelector('#gif-creator-status').textContent = this.gifCreatorFile ? 'Image sélectionnée. Crée maintenant ton animation.' : '';
        });
        modal.querySelector('#btn-generate-gif').addEventListener('click', () => this.generatePersonalGif());
        modal.querySelector('#btn-save-gif').addEventListener('click', () => this.savePersonalGif());
        document.getElementById('btn-create-personal-gif')?.addEventListener('click', () => this.openGifCreator());
    },

    openGifCreator() {
        this.ensureGifCreator();
        document.getElementById('modal-gif-creator')?.classList.remove('hidden');
    },

    closeGifCreator() {
        document.getElementById('modal-gif-creator')?.classList.add('hidden');
        if (this.gifCreatorPreviewUrl) URL.revokeObjectURL(this.gifCreatorPreviewUrl);
        this.gifCreatorPreviewUrl = null;
        this.gifCreatorBlob = null;
        this.gifCreatorFile = null;
    },

    async generatePersonalGif() {
        const modal = document.getElementById('modal-gif-creator');
        const status = modal?.querySelector('#gif-creator-status');
        const generateBtn = modal?.querySelector('#btn-generate-gif');
        const saveBtn = modal?.querySelector('#btn-save-gif');
        const file = this.gifCreatorFile;
        if (!file) { if (status) status.textContent = 'Choisis d’abord une image.'; return; }
        if (file.size > 8 * 1024 * 1024) { if (status) status.textContent = 'Image trop lourde : maximum 8 Mo.'; return; }
        if (file.type === 'image/gif') {
            this.gifCreatorBlob = file;
        } else {
            if (typeof GIF === 'undefined') { if (status) status.textContent = 'Le créateur GIF ne s’est pas chargé. Recharge la page et réessaie.'; return; }
            generateBtn.disabled = true;
            if (status) status.textContent = 'Création de l’animation…';
            try {
                const image = await new Promise((resolve, reject) => {
                    const img = new Image();
                    const url = URL.createObjectURL(file);
                    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
                    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Image illisible')); };
                    img.src = url;
                });
                const maxSide = 360;
                const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
                const width = Math.max(1, Math.round(image.naturalWidth * scale));
                const height = Math.max(1, Math.round(image.naturalHeight * scale));
                const canvas = document.createElement('canvas');
                canvas.width = width; canvas.height = height;
                const ctx = canvas.getContext('2d');
                const encoder = new GIF({ workers: 2, quality: 12, width, height, workerScript: 'js/vendor/gif.worker.js' });
                for (let frame = 0; frame < 16; frame++) {
                    const phase = frame / 15;
                    const zoom = 1 + (phase < 0.5 ? phase : 1 - phase) * 0.12;
                    ctx.clearRect(0, 0, width, height);
                    ctx.save();
                    ctx.translate(width / 2, height / 2);
                    ctx.scale(zoom, zoom);
                    ctx.drawImage(image, -width / 2, -height / 2, width, height);
                    ctx.restore();
                    encoder.addFrame(canvas, { copy: true, delay: 90 });
                }
                this.gifCreatorBlob = await new Promise((resolve, reject) => {
                    encoder.on('finished', resolve);
                    encoder.on('abort', () => reject(new Error('Création annulée')));
                    encoder.render();
                });
            } catch (error) {
                console.error('Création GIF :', error);
                if (status) status.textContent = 'Impossible de créer le GIF : ' + (error.message || 'erreur inconnue');
                generateBtn.disabled = false;
                return;
            }
            generateBtn.disabled = false;
        }
        if (this.gifCreatorPreviewUrl) URL.revokeObjectURL(this.gifCreatorPreviewUrl);
        this.gifCreatorPreviewUrl = URL.createObjectURL(this.gifCreatorBlob);
        const preview = modal.querySelector('#gif-creator-preview');
        preview.src = this.gifCreatorPreviewUrl;
        preview.classList.remove('hidden');
        modal.querySelector('#gif-creator-hint').classList.add('hidden');
        saveBtn.disabled = false;
        if (status) status.textContent = 'GIF prêt ! Tu peux maintenant l’enregistrer dans ta bibliothèque.';
    },

    async loadUserGifs() {
        const { data, error } = await supabaseClient.from('user_gifs').select('*').eq('owner_id', this.currentUserId).order('created_at', { ascending: false });
        if (error) { console.warn('Bibliothèque GIF personnelle indisponible :', error.message); return; }
        this.userGifs = data || [];
        this.renderGifList();
    },

    async savePersonalGif() {
        const modal = document.getElementById('modal-gif-creator');
        if (!this.gifCreatorBlob || !this.currentUserId) return;
        const button = modal.querySelector('#btn-save-gif');
        const status = modal.querySelector('#gif-creator-status');
        const title = modal.querySelector('#gif-title-input').value.trim() || 'Mon GIF';
        button.disabled = true;
        status.textContent = 'Enregistrement…';
        try {
            const path = `${this.currentUserId}/gif_${Date.now()}.gif`;
            const { error: uploadError } = await supabaseClient.storage.from('chat-media').upload(path, this.gifCreatorBlob, { contentType: 'image/gif', upsert: false });
            if (uploadError) throw uploadError;
            const { data: pub } = supabaseClient.storage.from('chat-media').getPublicUrl(path);
            const { data, error } = await supabaseClient.from('user_gifs').insert({ owner_id: this.currentUserId, label: title, media_url: pub.publicUrl, storage_path: path }).select().single();
            if (error) throw error;
            this.userGifs.unshift(data);
            this.renderGifList();
            status.textContent = 'GIF enregistré dans Mes GIF.';
            setTimeout(() => this.closeGifCreator(), 500);
        } catch (error) {
            console.error('Enregistrement GIF personnel :', error);
            status.textContent = 'Enregistrement impossible : ' + (error.message || 'vérifie la configuration SQL et le stockage.');
            button.disabled = false;
        }
    },

    setGifSearchStatus(message, isError = false) {
        const status = document.getElementById('gif-search-status');
        if (!status) return;
        status.textContent = message;
        status.classList.toggle('error', isError);
    },

    async searchGifs(query) {
        const requestId = ++this.gifSearchRequestId;
        try {
            const { data, error } = await supabaseClient.functions.invoke('giphy-search', {
                body: { query }
            });
            if (requestId !== this.gifSearchRequestId) return;
            if (error) throw error;
            this.gifSearchResults = Array.isArray(data?.results) ? data.results : [];
            this.setGifSearchStatus(this.gifSearchResults.length ? 'Powered by GIPHY' : 'Aucun GIF trouvé. Essaie un autre mot.');
            this.renderGifList();
        } catch (error) {
            if (requestId !== this.gifSearchRequestId) return;
            console.error('Recherche GIF :', error);
            this.setGifSearchStatus('Recherche indisponible. Vérifie la connexion au service GIF.', true);
            this.gifSearchResults = [];
            this.renderGifList();
        }
    },

    renderGifList() {
        const list = document.getElementById('gifs-grid');
        if (!list) return;
        list.innerHTML = '';

        const input = document.getElementById('gif-search-input');
        const isSearching = Boolean(input?.value.trim());
        const filters = document.getElementById('gif-library-filters');
        const mine = this.userGifs.map(gif => ({ url: gif.media_url, title: gif.label || 'Mon GIF', ownGifId: gif.id }));
        if (filters) filters.classList.toggle('hidden', isSearching);

        const seenUrls = new Set();
        const combined = [];
        const favorites = this.favoriteGifs.map(fav => ({
            url: fav.media_url,
            title: fav.label || 'GIF favori',
            favoriteId: fav.id
        }));

        let source;
        if (isSearching) {
            source = this.gifSearchResults;
        } else if (this.gifLibraryFilter === 'popular') {
            source = this.starterGifs;
        } else if (this.gifLibraryFilter === 'mine') {
            source = mine;
        } else if (this.gifLibraryFilter === 'favorites') {
            source = favorites;
        } else {
            source = [...mine, ...favorites, ...this.starterGifs];
        }

        source.forEach(gif => {
            if (!gif.url || seenUrls.has(gif.url) || (!/^https:\/\/media[0-9]*\.giphy\.com\//i.test(gif.url) && !gif.ownGifId)) return;
            seenUrls.add(gif.url);
            combined.push(gif);
        });

        if (!combined.length && !isSearching) {
            const empty = document.createElement('p');
            empty.className = 'gif-library-empty';
            empty.textContent = this.gifLibraryFilter === 'favorites'
                ? 'Aucun GIF favori pour le moment.'
                : 'Aucun GIF disponible pour le moment.';
            list.appendChild(empty);
            return;
        }

        combined.forEach((gif) => {
            const tile = document.createElement('div');
            tile.className = 'media-favorite-tile';
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'media-tile-btn gif-tile';
            btn.title = gif.title;
            const img = document.createElement('img');
            img.src = gif.url;
            img.alt = gif.title || 'GIF animé';
            img.loading = 'lazy';
            btn.appendChild(img);

            btn.addEventListener('click', async () => {
                document.getElementById('expression-picker').classList.add('hidden');
                await MessagesModule.sendMediaMessage({
                    type: 'gif',
                    mediaUrl: gif.url,
                    meta: { title: gif.title || 'GIF' }
                });
            });
            tile.appendChild(btn);

            if (gif.ownGifId) {
                const removeOwnBtn = document.createElement('button');
                removeOwnBtn.type = 'button'; removeOwnBtn.className = 'media-favorite-remove'; removeOwnBtn.textContent = '×';
                removeOwnBtn.title = 'Supprimer mon GIF'; removeOwnBtn.setAttribute('aria-label', 'Supprimer mon GIF');
                removeOwnBtn.addEventListener('click', async (event) => { event.stopPropagation(); await this.deleteOwnGif(gif.ownGifId); });
                tile.appendChild(removeOwnBtn);
            }
            if (gif.favoriteId) {
                const removeBtn = document.createElement('button');
                removeBtn.type = 'button';
                removeBtn.className = 'media-favorite-remove';
                removeBtn.textContent = '×';
                removeBtn.title = 'Retirer des favoris';
                removeBtn.setAttribute('aria-label', 'Retirer ce GIF des favoris');
                removeBtn.addEventListener('click', async (event) => {
                    event.stopPropagation();
                    await this.removeFromFavorites(gif.favoriteId);
                });
                tile.appendChild(removeBtn);
            }

            list.appendChild(tile);
        });
    },

    async deleteOwnGif(gifId) {
        const gif = this.userGifs.find(item => item.id === gifId);
        if (!gif || !confirm('Supprimer ce GIF personnel ?')) return;
        const { error } = await supabaseClient.from('user_gifs').delete().eq('id', gifId).eq('owner_id', this.currentUserId);
        if (error) { alert('Impossible de supprimer ce GIF.'); return; }
        this.userGifs = this.userGifs.filter(item => item.id !== gifId);
        if (gif.storage_path) {
            const { error: storageError } = await supabaseClient.storage.from('chat-media').remove([gif.storage_path]);
            if (storageError) console.warn('Nettoyage du GIF :', storageError);
        }
        this.renderGifList();
    },

};
