<p align="center">
  <a href="README.md">English</a> · <a href="README.ru.md">Русский</a> · <a href="README.de.md">Deutsch</a> · <strong>Français</strong> · <a href="README.es.md">Español</a> · <a href="README.hi.md">हिन्दी</a> · <a href="README.ar.md">العربية</a> · <a href="README.zh.md">简体中文</a>
</p>

# [MASHINA · Carnet d’entretien automobile auto-hébergé](https://kosavan.github.io/mashina/fr/)

Notez vos pleins et vos entretiens sur votre téléphone. Retrouvez le coût de chaque voiture. Vos données, factures et photos restent sur votre serveur.

[Simuler un plein](https://kosavan.github.io/mashina/guides/fr/demo.html) · [Guides en huit langues](https://kosavan.github.io/mashina/guides/fr/) · [Ouvrir la démo dans Telegram](https://t.me/mashinademobot?startapp)

Telegram sert uniquement à la démo. Toutes les données y sont fictives.

## Fonctions

- **Historique d’entretien** — Notez réparations, pièces, carburant et kilométrage. Joignez les factures et documents aux interventions correspondantes.
- **Coûts d’utilisation** — Consultez les dépenses par voiture, catégorie et période. Calculez la consommation entre deux pleins.
- **Travaux à prévoir** — Créez des rappels par date et kilométrage. Suivez les changements de pneus, la profondeur des sculptures, les dégâts de carrosserie et les réparations.

Choisissez votre langue à la connexion ou dans les réglages. La devise, les unités, les noms, les notes et les fichiers restent inchangés.

Installez MASHINA comme PWA. Les données saisies hors ligne se synchronisent à la reconnexion. L’envoi des photos nécessite une connexion. Les essais sur iPhone se poursuivent.

<a id="installation"></a>

## Première installation avec Docker Compose

[Sur un NAS, définissez un code à usage unique dans le panneau du conteneur et créez le premier compte dans le navigateur.](docs/container-image.md)

[1.24.0](https://github.com/kosavan/mashina/releases/tag/v1.24.0) · [compose.registry.yml](https://github.com/kosavan/mashina/releases/download/v1.24.0/compose.registry.yml)

Téléchargez le fichier Compose dans un nouveau dossier. Créez le sous-dossier `data` et enregistrez cette ligne dans `.env`.

```dotenv
MASHINA_IMAGE=ghcr.io/kosavan/mashina:1.24.0
```

Exécutez les commandes dans ce dossier. Ouvrez http://localhost:8000 et connectez-vous. Configurez HTTPS pour un accès à distance.

```sh
docker compose -f compose.registry.yml pull
docker compose -f compose.registry.yml run --rm --no-deps --user 0:0 --cap-add CHOWN --entrypoint sh mashina -c 'chown 10001:10001 /app/data'
docker compose -f compose.registry.yml up -d --no-build
docker compose -f compose.registry.yml exec mashina /app/.venv/bin/python -m backend.cli create-admin
```

[Sans Docker sous Linux, macOS ou Windows (EN)](docs/standalone.md)

## Home Assistant

Activez l’API de MASHINA et créez une clé en lecture seule pour les véhicules choisis. Ajoutez [le dépôt de l’intégration](https://github.com/kosavan/mashina-home-assistant) comme intégration personnalisée dans HACS, installez-la et redémarrez Home Assistant. Ajoutez MASHINA avec l’URL HTTPS du serveur sans `/api` et la clé.

La configuration et les noms des six capteurs par voiture suivent la langue de Home Assistant. Les identifiants uniques sont conservés lors des mises à jour.

[Fichier YAML du tableau de bord](docs/mashina-card.yaml) · [Guide détaillé en anglais](docs/integrations.md#home-assistant)

## Mise à jour et restauration

Synchronisez les appareils. Gardez une sauvegarde complète avec les pièces jointes, la configuration privée et l’image précédente. Mettez à jour dans le même dossier puis vérifiez la version dans `/api/v1/health`, les données et les photos. Pour revenir en arrière, arrêtez le service, conservez séparément les nouvelles saisies et restaurez la sauvegarde avec l’image et les réglages correspondants.

[Guide détaillé en anglais](docs/updating.md) · [Licence](LICENSE)
