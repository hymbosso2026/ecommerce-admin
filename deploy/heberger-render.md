# 🚀 Obtenir un lien public en 10 minutes (gratuit) — Guide Render

Ce guide explique comment mettre la boutique **en ligne sur Internet**, pour partager un lien à vos clients, **sans payer** et **sans carte bancaire**.

Résultat attendu :
- Lien client (boutique) : `https://votre-app.onrender.com/shop.html`
- Lien administrateur : `https://votre-app.onrender.com/login.html`

---

## Étape 1 — Créer un compte Render

1. Ouvrez **https://render.com**
2. Cliquez **Get Started** → inscrivez-vous avec **votre compte GitHub** (celui de `hymbosso2026`).
3. Autorisez Render à accéder à vos dépôts (choisissez « All repositories » pour simplifier).

## Étape 2 — Créer le service web

1. Dans le tableau de bord Render, cliquez **New +** → **Web Service**.
2. Sélectionnez le dépôt **`hymbosso2026/ecommerce-admin`**.
3. Remplissez les champs :

| Champ | Valeur |
|---|---|
| Name | `ecommerce-admin` (ou votre nom de boutique) |
| Environment | **Node** |
| Build Command | *(laisser vide)* |
| Start Command | `node --no-warnings server.js` |
| Instance Type | **Free** |
| Node Version | **22.x** |

> 💡 L'application **n'a aucune dépendance npm** : aucun `npm install` n'est nécessaire, le déploiement est instantané.

4. Cliquez **Create Web Service**.

## Étape 3 — Attendre le déploiement

- Render affiche la progression (« Your service is live » en 1 à 3 minutes).
- Le lien public apparaît en haut de la page, par exemple :
  `https://ecommerce-admin-8x2z.onrender.com`

## Étape 4 — Vos deux liens

| Pour qui | Lien |
|---|---|
| **Clients (achats)** | `https://votre-app.onrender.com/shop.html` |
| **Administrateur (vous)** | `https://votre-app.onrender.com/login.html` |

Compte de départ : `admin` / `123456`

## Étape 5 — SÉCURITÉ (à faire immédiatement)

1. Connectez-vous sur le lien administrateur.
2. Ouvrez **Sécurité / Security Center**.
3. **Changez le mot de passe** admin (menu « Changer le mot de passe »).
4. **Activez la 2FA** (Google Authenticator) : un niveau de protection de plus.
5. HTTPS est **automatique** sur Render (certificat gratuit).

## Étape 6 — Activer les emails réels (important pour les clients)

Quand un client s'inscrit, le **code de vérification** doit arriver dans sa boîte mail :

1. Sur Render : votre service → **Environment** → ajoutez :
   - `SMTP_HOST` = `smtp.gmail.com` (exemple Gmail)
   - `SMTP_PORT` = `587`
   - `SMTP_USER` = `votre-compte@gmail.com`
   - `SMTP_PASS` = le **mot de passe d'application** (Google → Sécurité → Validation en 2 étapes → Mots de passe d'application)
   - `SMTP_FROM` = `votre-compte@gmail.com`
2. Cliquez **Save Changes** (Render redéploie automatiquement).

Sans cette configuration, l'application reste en mode démonstration : le code est visible dans **Admin → Emails (boîte d'envoi)**, mais le client ne reçoit rien.

## ⚠️ À savoir (gratuit)

- **Mise en veille** : l'instance gratuite s'endort après ~15 minutes sans visite. La première ouverture du lien peut prendre 30 à 60 secondes (normal, c'est le réveil).
- **Données** : sans disque payant, la base est réinitialisée à chaque redéploiement (les données de démonstration reviennent automatiquement). Pour une boutique de production permanente, ajoutez un **Render Disk** (option payante, ~0,25 $/Go/mois) ou suivez `deploy/deploy.md` pour un VPS (Docker, données persistantes).

## Alternative — Railway

Railway fonctionne de la même façon : **railway.app** → New Project → Deploy from GitHub repo → choisir le dépôt → Railway détecte le `Dockerfile` dans `deploy/`. Lien public dans l'onglet **Networking → Generate Domain**.

---

**Conseil** : pour la soutenance, ouvrez les liens sur votre téléphone pour montrer que l'application fonctionne vraiment en ligne, avec une vraie commande passée par le client et visible côté administrateur.
