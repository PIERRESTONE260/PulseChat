# PulseChat — migration progressive React + TypeScript

## Objectif
Introduire React et TypeScript progressivement, sans remplacer immédiatement l'application HTML/CSS/JavaScript existante et sans modifier son apparence ni ses flux de messagerie.

## État initial vérifié
- Interface actuelle : HTML statique, CSS et JavaScript natif.
- Entrée principale : `index.html`.
- Modules métier existants dans `js/` (authentification, messages, conversations, groupes, appels, médias, présence, paramètres).
- Supabase reste le backend existant.
- Le projet Supabase est actif et utilise PostgreSQL 17.
- La clé frontend trouvée dans `js/supabase-config.js` est une clé publishable. Ne jamais exposer une clé `service_role` ou une clé secrète dans le navigateur.

## Première étape réalisée
- Création de cette branche isolée : `feature/react-typescript-migration`.
- Génération du contrat TypeScript `src/types/database.types.ts` directement depuis le schéma public Supabase actuel.
- Aucun fichier de l'application en production, aucune donnée et aucune règle RLS n'ont été modifiés.

## Étapes suivantes
1. Ajouter React, React DOM, TypeScript, Vite et Zod avec versions épinglées et lockfile régénéré.
2. Monter React dans une zone isolée de l'interface, sans remplacer les pages existantes.
3. Migrer un composant non critique à la fois, en conservant les classes CSS et les identifiants DOM attendus par les scripts historiques.
4. Typage Supabase avec `Database` et validation des entrées avec Zod.
5. Ajouter les tests de non-régression (authentification, conversations, messages, groupes, appels, médias et affichage responsive).
6. Migrer progressivement les modules métier, puis retirer les anciens scripts uniquement après validation.

## Audit Supabase — constats à traiter séparément
Le contrôle de sécurité Supabase du 27 décembre 2026 a signalé :
- 1 fonction `SECURITY DEFINER` exécutable par le rôle `anon` : `is_username_available(text)`.
- 16 fonctions `SECURITY DEFINER` exécutables par `authenticated`. Elles doivent être examinées une par une : certaines peuvent être intentionnelles, mais leurs contrôles d'identité, de rôle et de propriété doivent être vérifiés.
- La protection des mots de passe compromis est désactivée.
- 5 tables RLS activé sans politique : `reports`, `status_poll_options`, `status_poll_votes`, `status_polls`, `status_reactions`. Vérifier si elles doivent rester inaccessibles via l'API ou recevoir des politiques précises.

**Important :** ne pas ajouter des politiques génériques. Définir les droits selon le modèle de données réel et tester chaque parcours avec des comptes de test. Les fonctions privilégiées ne doivent pas être modifiées en bloc.

## Règles de migration
- Ne pas toucher à `main` pendant les travaux.
- Ne pas modifier le design existant.
- Ne jamais utiliser une clé secrète côté client.
- Ne pas déployer automatiquement des changements SQL en production.
- Chaque correction de sécurité doit être revue et testée avant fusion.
