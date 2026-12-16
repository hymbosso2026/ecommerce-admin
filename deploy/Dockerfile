# ============================================================
#  E-Commerce Admin — image de production
#  Base : Node.js 22 (LTS) Alpine — léger, sans dépendance npm
#  Build :  docker build -f deploy/Dockerfile -t ecommerce-admin .
# ============================================================
FROM node:22-alpine

# Utilisateur applicatif sans privilèges (bonne pratique sécurité)
RUN addgroup -S app && adduser -S app -G app

WORKDIR /app

# Sources d'exécution uniquement (le .dockerignore exclut db, logs, pptx, screenshots)
COPY package.json ./
COPY server.js db.js totp.js smtp.js ./
COPY js ./js
COPY css ./css
COPY lib ./lib
COPY index.html login.html shop.html ./

# Répertoires de données persistants (montés en volume au runtime)
RUN mkdir -p data/uploads data/backups data/logs

# Images produits de démonstration (casque + montre)
COPY data/uploads/headphones.png data/uploads/smartwatch.png ./data/uploads/

RUN chown -R app:app /app

USER app

ENV NODE_ENV=production \
    PORT=8080 \
    TRUST_PROXY=1

EXPOSE 8080

# Aucune dépendance npm : SQLite est intégré à Node (node:sqlite)
CMD ["node", "--no-warnings", "server.js"]
