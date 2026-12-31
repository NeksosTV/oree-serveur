# Serveur Tisombre

Comptes par e-mail, contacts, messages et catalogue de jeux du launcher Tisombre.

Démarrage : `npm install`, puis `npm start`. Réglages (variables d'environnement) :

- `DATABASE_URL` : adresse de la base Postgres (Neon)
- `BREVO_API_KEY` : clé API Brevo, pour envoyer les codes
- `MAIL_FROM` : adresse d'envoi, vérifiée dans Brevo
- `ADMIN_ID` : identifiant de l'administrateur, à copier dans Tisombre
- `CONTACT_EMAIL` : facultatif, adresse affichée sur la page `/confidentialite`

Ne mets jamais ces valeurs dans ce dépôt.
