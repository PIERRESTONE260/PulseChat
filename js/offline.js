/**
 * PULSE OFFLINE — cache local des conversations et file d'attente des messages texte.
 * Les appels, la présence et les médias non téléchargés restent des fonctions en ligne.
 */
(() => {
  const DB_NAME = 'pulsechat-offline';
  const DB_VERSION = 2;
  const MESSAGE_STORE = 'messages';
  const OUTBOX_STORE = 'outbox';
  const CONVERSATION_STORE = 'conversations';
  let dbPromise = null;
  let flushing = false;

  function openDB() {
    if (!('indexedDB' in window)) return Promise.reject(new Error('IndexedDB indisponible'));
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(MESSAGE_STORE)) {
          const store = db.createObjectStore(MESSAGE_STORE, { keyPath: 'id' });
          store.createIndex('conversation_id', 'conversation_id', { unique: false });
        }
        if (!db.objectStoreNames.contains(OUTBOX_STORE)) {
          const store = db.createObjectStore(OUTBOX_STORE, { keyPath: 'local_id' });
          store.createIndex('conversation_id', 'conversation_id', { unique: false });
          store.createIndex('created_at', 'created_at', { unique: false });
        }
        if (!db.objectStoreNames.contains(CONVERSATION_STORE)) {
          const store = db.createObjectStore(CONVERSATION_STORE, { keyPath: 'id' });
          store.createIndex('user_id', 'user_id', { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Ouverture du stockage hors ligne impossible'));
      request.onblocked = () => reject(new Error('Stockage hors ligne bloqué par un autre onglet'));
    }).catch((error) => {
      dbPromise = null;
      throw error;
    });
    return dbPromise;
  }

  async function readAll(storeName, indexName, key) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const request = tx.objectStore(storeName).index(indexName).getAll(key);
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  async function writeItems(storeName, items) {
    if (!items?.length) return;
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      items.forEach((item) => store.put(item));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Écriture locale annulée'));
    });
  }

  async function deleteItem(storeName, key) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Suppression locale annulée'));
    });
  }

  function setConnectionBanner() {
    const banner = document.getElementById('connection-banner');
    if (!banner) return;
    if (!navigator.onLine) {
      banner.textContent = 'Hors connexion : vos messages texte seront conservés et envoyés au retour du réseau.';
      banner.classList.remove('hidden');
    } else {
      banner.textContent = 'Connexion rétablie. Synchronisation de vos messages…';
    }
  }

  const PulseOffline = {
    async init(userId) {
      this.userId = userId || null;
      try { await openDB(); }
      catch (error) { console.warn('[PULSE OFFLINE] Stockage local indisponible :', error); }
      setConnectionBanner();
      window.addEventListener('offline', setConnectionBanner);
      if (navigator.onLine) await this.flushOutbox();
    },

    async cacheMessages(conversationId, messages) {
      if (!conversationId || !Array.isArray(messages) || !messages.length) return;
      try { await writeItems(MESSAGE_STORE, messages.map((message) => ({ ...message, conversation_id: conversationId, user_id: this.userId }))); }
      catch (error) { console.warn('[PULSE OFFLINE] Cache des messages impossible :', error); }
    },

    async getMessages(conversationId) {
      try {
        const rows = await readAll(MESSAGE_STORE, 'conversation_id', conversationId);
        return rows.filter((row) => row.user_id === this.userId).sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0));
      } catch (error) {
        console.warn('[PULSE OFFLINE] Lecture du cache impossible :', error);
        return [];
      }
    },

    async getPendingMessages(conversationId) {
      try {
        const rows = await readAll(OUTBOX_STORE, 'conversation_id', conversationId);
        return rows.filter((row) => row.sender_id === this.userId).sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
      } catch (error) {
        console.warn('[PULSE OFFLINE] Lecture de la file impossible :', error);
        return [];
      }
    },

    async cacheConversations(userId, conversations) {
      if (!userId || !Array.isArray(conversations) || !conversations.length) return;
      try {
        await writeItems(CONVERSATION_STORE, conversations.map((item) => ({ ...item, user_id: userId })));
      } catch (error) {
        console.warn('[PULSE OFFLINE] Cache des conversations impossible :', error);
      }
    },

    async getConversations(userId) {
      if (!userId) return [];
      try { return await readAll(CONVERSATION_STORE, 'user_id', userId); }
      catch (error) {
        console.warn('[PULSE OFFLINE] Lecture des conversations impossible :', error);
        return [];
      }
    },

    async enqueueMessage(payload) {
      if (!payload?.conversation_id || !payload?.sender_id || !payload?.content) {
        throw new Error('Message hors ligne incomplet');
      }
      const localId = (window.crypto?.randomUUID?.() || ('offline-' + Date.now() + '-' + Math.random().toString(36).slice(2)));
      const item = {
        local_id: localId,
        conversation_id: payload.conversation_id,
        sender_id: payload.sender_id,
        content: payload.content,
        type: 'text',
        reply_to_id: payload.reply_to_id || null,
        created_at: new Date().toISOString()
      };
      await writeItems(OUTBOX_STORE, [item]);
      return { ...item, id: localId, pending: true };
    },

    async flushOutbox() {
      if (flushing || !navigator.onLine || !window.supabaseClient) return 0;
      flushing = true;
      let sent = 0;
      try {
        const db = await openDB();
        const items = await new Promise((resolve, reject) => {
          const tx = db.transaction(OUTBOX_STORE, 'readonly');
          const request = tx.objectStore(OUTBOX_STORE).getAll();
          request.onsuccess = () => resolve(request.result || []);
          request.onerror = () => reject(request.error);
        });
        items.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
        for (const item of items) {
          if (!navigator.onLine) break;
          if (item.sender_id !== this.userId) continue;
          const payload = {
            conversation_id: item.conversation_id,
            sender_id: item.sender_id,
            content: item.content,
            type: 'text',
            reply_to_id: item.reply_to_id || null
          };
          const { error } = await window.supabaseClient.from('messages').insert(payload);
          if (error) {
            console.warn('[PULSE OFFLINE] Synchronisation interrompue :', error);
            break;
          }
          await deleteItem(OUTBOX_STORE, item.local_id);
          sent += 1;
          window.dispatchEvent(new CustomEvent('pulsechat:offline-message-sent', {
            detail: { conversationId: item.conversation_id, localId: item.local_id }
          }));
        }
      } catch (error) {
        console.warn('[PULSE OFFLINE] Synchronisation impossible :', error);
      } finally {
        flushing = false;
      }
      return sent;
    }
  };

  window.PulseOffline = PulseOffline;
})();