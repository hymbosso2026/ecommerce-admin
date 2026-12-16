# Guide de déploiement — E-Commerce Admin v3.3

Application de gestion e-commerce complète : **back-office administrateur** (Vue 3 + ECharts) + **boutique client**, avec API REST Node.js et base **SQLite** (zéro dépendance npm, SQLite intégré à Node 22).

- **Comptes par défaut** : `admin/123456`, `manager/manager123`, `cashier/cashier123`, `viewer/viewer123`
- **Boutique** : `http://<serveur>:8080/shop.html`
- **Administration** : `http://<serveur>:8080/login.html`
- **Port interne** : `8080` (configurable via `PORT`)
- **Prérequis** : Node.js **22.13+** (22 LTS recommandé) ou Docker

---

## Sommaire

1. [Démarrage rapide (local)](#1-démarrage-rapide-local)
2. [Déploiement Docker Compose (recommandé)](#2-déploiement-docker-compose-recommandé)
3. [Déploiement bare-metal (systemd + Nginx)](#3-déploiement-bare-metal-systemd--nginx)
4. [HTTPS avec Certbot](#4-https-avec-certbot)
5. [Sauvegardes et restauration](#5-sauvegardes-et-restauration)
6. [Sécurité — liste de contrôle](#6-sécurité--liste-de-contrôle)
7. [Mise à jour](#7-mise-à-jour)
8. [Dépannage](#8-dépannage)

---

## 1. Démarrage rapide (local)

```bash
node --no-warnings server.js
# ou
npm start
```

- Boutique : http://localhost:8080/shop.html
- Admin : http://localhost:8080/login.html

> `node server.js --reset` **réinitialise** la base avec les données de démonstration. À ne pas utiliser en production.

---

## 2. Déploiement Docker Compose (recommandé)

C'est la méthode la plus simple et reproductible : tout est isolé dans un conteneur, avec volume persistant pour les données.

### 2.1 Installer Docker

```bash
# Debian / Ubuntu
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER   # puis se reconnecter
```

### 2.2 Lancer l'application

Depuis la **racine du projet** :

```bash
docker compose -f deploy/docker-compose.yml up -d --build
```

Vérification :

```bash
docker compose -f deploy/docker-compose.yml ps
docker compose -f deploy/docker-compose.yml logs -f ecommerce-admin
```

L'application est accessible sur `http://<IP-du-serveur>:8080`.

### 2.3 Données persistantes

Le volume Docker `ecommerce-data` conserve :

- `data/ecommerce.db` — la base SQLite
- `data/backups/` — les sauvegardes automatiques (14 conservées, toutes les 6 h)
- `data/uploads/` — les images produits
- `data/logs/` — les journaux d'audit et d'erreurs

**Sauvegarde du volume** :

```bash
docker run --rm -v ecommerce-data:/data -v "$PWD":/backup alpine \
  tar czf /backup/ecommerce-data-$(date +%F).tar.gz -C /data .
```

---

## 3. Déploiement bare-metal (systemd + Nginx)

Pour un VPS sans Docker (Debian/Ubuntu).

### 3.1 Installer Node.js 22

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs nginx
```

### 3.2 Copier l'application

```bash
sudo mkdir -p /opt/ecommerce-admin
sudo cp -r server.js db.js totp.js js css lib index.html login.html shop.html package.json /opt/ecommerce-admin/
sudo useradd -r -s /usr/sbin/nologin ecommerce
sudo mkdir -p /opt/ecommerce-admin/data/{uploads,backups,logs}
sudo chown -R ecommerce:ecommerce /opt/ecommerce-admin
```

### 3.3 Installer le service systemd

```bash
sudo cp deploy/ecommerce-admin.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now ecommerce-admin
sudo systemctl status ecommerce-admin
```

### 3.4 Configurer Nginx

```bash
sudo cp deploy/nginx.conf /etc/nginx/sites-available/ecommerce-admin
sudo sed -i 's/votre-domaine.com/VOTRE_DOMAINE/' /etc/nginx/sites-available/ecommerce-admin
sudo ln -s /etc/nginx/sites-available/ecommerce-admin /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

---

## 4. HTTPS avec Certbot

```bash
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d votre-domaine.com
```

Certbot modifie automatiquement Nginx et renouvelle le certificat. Décommentez ensuite le bloc `443 ssl` dans `deploy/nginx.conf` si nécessaire.

---

## 5. Sauvegardes et restauration

L'application effectue **automatiquement** une sauvegarde toutes les 6 heures (14 conservées) dans `data/backups/`.

### Sauvegarde manuelle

Via l'interface : **Sécurité → Sauvegardes → Créer** (réservé à l'admin).

### Restauration

```bash
sudo systemctl stop ecommerce-admin        # ou : docker compose ... down
cp data/backups/<fichier>.db data/ecommerce.db
sudo systemctl start ecommerce-admin
```

> Sauvegardez aussi le volume Docker complet (section 2.3) pour inclure les images produits.

---

## 6. Sécurité — liste de contrôle

| Élément | État |
|---|---|
| Mots de passe salés + hashés (SHA-256) | ✅ intégré |
| Verrouillage de compte (5 échecs / 5 min) | ✅ intégré |
| Sessions glissantes 30 min (admin) / 30 j (client) | ✅ intégré |
| 2FA TOTP (RFC 6238) pour l'admin | ✅ intégré |
| Limitation de débit par IP | ✅ intégré |
| En-têtes OWASP + CSP | ✅ intégré |
| Journal d'audit fichier | ✅ intégré |
| Paramètres SQL préparés / validation des entrées | ✅ intégré |
| Rôles admin / manager / cashier / viewer | ✅ intégré |

### À faire avant la mise en production

1. **Changer immédiatement** le mot de passe `admin` (Sécurité → Mot de passe).
2. **Activer la 2FA** sur le compte admin.
3. Utiliser **HTTPS** (section 4) — obligatoire pour protéger les identifiants.
4. Placer Nginx devant l'application et ne pas exposer le port 8080 directement sur Internet.
5. Activer un **pare-feu** : `sudo ufw allow 80,443/tcp && sudo ufw enable`.
6. Effectuer des **sauvegardes externes** régulières (volume Docker + base).
7. Activer les **mises à jour** du système et de Node.js.

---

## 7. Mise à jour

```bash
cd /chemin/vers/ecommerce-admin
git pull origin master

# Docker
docker compose -f deploy/docker-compose.yml up -d --build

# Bare-metal
sudo cp -r server.js db.js totp.js js css lib *.html package.json /opt/ecommerce-admin/
sudo systemctl restart ecommerce-admin
```

> La structure de la base est migrée automatiquement au démarrage (aucune action manuelle).

---

## 7. Emails réels (SMTP)

Par défaut, les courriels (code de vérification d'inscription, reçus de paiement, alertes de stock…) restent dans la boîte d'envoi interne, visible par l'admin. Pour qu'ils arrivent **réellement** dans la boîte mail des clients :

1. Créez un compte d'envoi (ex. Gmail) et générez un **« mot de passe d'application »** (Google → Sécurité → Validation en 2 étapes → Mots de passe d'application).
2. Définissez les variables d'environnement :

```bash
export SMTP_HOST=smtp.gmail.com
export SMTP_PORT=587
export SMTP_USER=votre-compte@gmail.com
export SMTP_PASS="le mot de passe d'application"
export SMTP_FROM=votre-compte@gmail.com
```

3. Redémarrez l'application. Dans la console admin, **Paramètres** indique si l'email est « configuré ».

| Fournisseur | SMTP_HOST | Port | Remarque |
|---|---|---|---|
| Gmail | smtp.gmail.com | 587 | mot de passe d'application |
| Outlook | smtp.office365.com | 587 | mot de passe normal |
| QQ Mail | smtp.qq.com | 587 | code d'autorisation |
| 163 | smtp.163.com | 465 | `SMTP_SECURE=1` |

Les échecs d'envoi sont journalisés dans `data/logs/email-*.log` (l'application continue de fonctionner).

---

## 8. Dépannage

| Symptôme | Cause probable | Solution |
|---|---|---|
| `ERREUR: cannot find module 'node:sqlite'` | Node < 22.13 | Installer Node 22 LTS récent |
| Port 8080 occupé | Autre processus | `PORT=8081 node server.js` |
| `403 Forbidden` sur `/data/...` | Accès direct interdit (sécurité) | Normal : passer par l'interface |
| Bloqué après 5 mauvais mots de passe | Verrouillage de compte | Attendre 5 min ou redémarrer avec `--reset` (perte de données) |
| Le rate limiting ne distingue pas les clients derrière Nginx | `TRUST_PROXY` absent | Vérifier `TRUST_PROXY=1` |

---

**Auteur** : Nkwemi Keyim Hymbosso — *Génie Logiciel, Cameroun*
