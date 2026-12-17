# Configuration des notifications Web Push PulseChat

Le code Push est préparé, mais les notifications hors application ne fonctionnent qu'après ces opérations dans le projet Supabase.

## 1. Générer une paire VAPID

Depuis la console du navigateur (DevTools) sur une page HTTPS, exécuter ce code une seule fois et conserver les deux valeurs affichées dans un endroit sûr :

```js
(async () => {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]
  );
  const publicBytes = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const privateBytes = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey)).slice(-32);
  const b64url = bytes => btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  console.log("VAPID_PUBLIC_KEY =", b64url(publicBytes));
  console.log("VAPID_PRIVATE_KEY =", b64url(privateBytes));
})();
```

La clé privée ne doit jamais être publiée dans GitHub, dans le code du navigateur ou dans une conversation. Ne régénérez pas les clés après l'enregistrement des abonnements, sinon les appareils devront s'abonner à nouveau.

## 2. Configurer les secrets Supabase

Dans Supabase Dashboard > Project Settings > Edge Functions > Secrets, ajouter :

- `VAPID_PUBLIC_KEY` : valeur publique générée.
- `VAPID_PRIVATE_KEY` : valeur privée générée.
- `VAPID_SUBJECT` : une adresse de contact, par exemple `mailto:admin@votre-domaine.com`.
- `PUSH_WEBHOOK_SECRET` : une longue valeur aléatoire que vous créez vous-même.
- `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` : utiliser les valeurs serveur de votre projet si elles ne sont pas déjà disponibles comme secrets système.

Ne jamais placer `SUPABASE_SERVICE_ROLE_KEY`, `VAPID_PRIVATE_KEY` ou `PUSH_WEBHOOK_SECRET` dans le frontend.

## 3. Appliquer la migration SQL

Dans Supabase Dashboard > SQL Editor, exécuter le contenu de :

`supabase/migrations/202612120001_push_subscriptions.sql`

Cette migration crée `push_subscriptions` avec des règles RLS qui limitent chaque utilisateur à ses propres appareils.

## 4. Déployer la fonction Edge

Depuis un terminal local où le projet est cloné et Supabase CLI est connecté :

```bash
supabase functions deploy send-push-notification --no-verify-jwt
```

Le webhook est protégé par le secret personnalisé `x-webhook-secret`. Ne pas exposer ce secret dans le frontend.

## 5. Créer le Database Webhook

Dans Supabase Dashboard > Database > Webhooks, créer un webhook :

- Table : `public.messages`
- Événement : INSERT uniquement
- Méthode : POST
- URL : `https://yymvevbeqvgjzqsnpxge.supabase.co/functions/v1/send-push-notification`
- En-tête personnalisé : `x-webhook-secret: VOTRE_PUSH_WEBHOOK_SECRET`

La valeur de l'en-tête doit correspondre exactement au secret enregistré dans Edge Functions Secrets.

## 6. Ajouter la clé publique dans PulseChat

Dans `js/push-config.js`, remplacer `VOTRE_CLE_PUBLIQUE_VAPID` par la valeur de `VAPID_PUBLIC_KEY`. Ce fichier est chargé par `js/settings.js`. Seule la clé publique est destinée au frontend. Publier ensuite cette modification sur l'hébergement.

## 7. Tester

1. Ouvrir PulseChat sur deux comptes différents, chacun sur un appareil/navigateur compatible.
2. Dans Paramètres > Notifications, activer « Activer sur cet appareil » pour le compte destinataire.
3. Fermer complètement l'onglet PulseChat du destinataire.
4. Depuis l'autre compte, envoyer un nouveau message.
5. Vérifier l'arrivée de la notification système.

Le navigateur et le système doivent autoriser les notifications. Le son dépend des réglages du système et du navigateur : le Web Push ne permet pas d'imposer un son personnalisé de façon fiable sur toutes les plateformes. Sur iPhone/iPad, le Push Web nécessite une version compatible d'iOS/iPadOS et une application web ajoutée à l'écran d'accueil.
