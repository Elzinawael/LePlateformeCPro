# ConduiPRO — sécurité et isolation multi-écoles

## Modèle d'identité
- Les opérateurs de la plateforme sont inscrits dans `public.platform_admins`.
- Chaque école possède un seul rôle opérationnel : `owner`.
- Les élèves sont des profils séparés, liés à `students.user_id`.
- Aucun rôle Employé ou Instructeur n'est autorisé dans `school_members`. Le nom du moniteur est une donnée de planification, pas un compte utilisateur.

## Frontières d'autorisation
- Les routes `/admin`, `/school` et `/student` sont protégées par middleware serveur.
- L'administrateur de plateforme provisionne les écoles via une route serveur qui utilise la clé Supabase uniquement côté serveur.
- Un propriétaire ne peut lire ou modifier que les données de son école.
- Un élève peut lire uniquement son dossier et ses données pédagogiques, demandes, permis, contrat et solde.
- Les écritures de progression, changements de phase, décisions sur les demandes, revues de permis, contrats et paiements sont soumises à des contrôles serveur et aux politiques RLS.
- Les documents sont conservés dans le bucket privé `student-documents`, avec un chemin par école et élève et des URL signées de courte durée.

## Fonctions SQL internes
Les helpers RLS `private.is_school_member`, `private.has_school_role` et `private.current_student_id` sont placés dans le schéma non exposé `private`. Les anciennes fonctions publiques ne sont plus exécutables par les clients authentifiés ou anonymes.

Les fonctions métier de traitement des demandes et de vérification des permis contrôlent explicitement le rôle `owner`. Les fonctions financières utilisent `SECURITY INVOKER`, de sorte que les mêmes privilèges et politiques RLS que le propriétaire s'appliquent.

## Provisionnement des comptes
- Le mot de passe temporaire d'un propriétaire est généré côté serveur et affiché une seule fois après la création de l'école.
- Le compte élève est créé automatiquement avec le code école et le numéro de contrat comme identifiants métier.
- Le mot de passe temporaire élève est généré côté serveur avec 144 bits d’aléa cryptographique, sans être dérivé des informations personnelles ou du numéro de contrat, puis affiché une seule fois à l’école.
- La création initiale et la réinitialisation utilisent le même générateur cryptographique ESM; le préfixe garantit majuscule, minuscule, chiffre et symbole.
- Les API de création d'élève, de réinitialisation et de premier changement de mot de passe vérifient l'origine de la requête. En cas de reverse proxy qui réécrit l'origine interne, elles acceptent le signal navigateur `Sec-Fetch-Site: same-origin`; les requêtes `cross-site` restent refusées.
- La logique d'origine est partagée par les trois routes et testée sans appel réseau : correspondance stricte, fallback same-origin pour reverse proxy, refus des origines étrangères, `same-site` et en-têtes manquants.
- Le premier changement de mot de passe est effectué par une route serveur qui enregistre le nouveau secret et désactive l’obligation de changement dans la même mise à jour Auth.
- Le propriétaire peut réinitialiser le mot de passe d’un élève uniquement dans sa propre école; l’API vérifie le profil, l’adhésion active, l’état de l’école et la correspondance entre le dossier et le compte Auth.
- Chaque réinitialisation génère un nouveau secret aléatoire côté serveur, réactive `must_change_password` et ne renvoie le mot de passe qu’une seule fois dans la réponse sans cache.
- Chaque réinitialisation tente d'inscrire dans `audit_logs` l'école, le propriétaire, l'élève et le type d'action; aucun mot de passe ni identifiant de connexion secret n'est enregistré.
- Si l'écriture du journal d'audit échoue après la mise à jour Auth, la réinitialisation reste considérée comme réussie afin de ne pas masquer le nouvel accès; l'interface affiche un avertissement à l'école.
- Les routes de bootstrap historiques qui créaient des comptes Employé/Instructeur sont désactivées.
- Ne jamais transmettre `SUPABASE_SECRET_KEY` au navigateur ou au dépôt Git.

## Finance
- Un seul contrat actif par élève et école.
- La sauvegarde du contrat crée ou met à jour la facture correspondante.
- Les paiements verrouillent la facture, vérifient le solde restant et refusent un paiement supérieur au montant dû.
- Le solde élève est calculé à partir des factures ouvertes et des paiements enregistrés.

## État et limites connues
- Le test de démonstration confirme les portées propriétaire/élève dans le même établissement.
- Les tests multi-écoles complets (école A contre école B) et les essais de navigation réels sur les écrans de production restent à compléter.
- Supabase signale encore la protection des mots de passe compromis comme désactivée. L'activation se configure dans Authentication > Password security et dépend du plan Supabase.
- Les avis d'information RLS sur les tables internes `conduipro_bootstrap_guard` et `instructor_student_assignments` reflètent des tables sans accès client ; elles ne sont pas exposées aux comptes de l'application.
