# Les Arcs 3D

Carte 3D du domaine Les Arcs / Peisey-Vallandry (et La Plagne), pour préparer ses journées de ski.

## Lancer l'app
Double-cliquez sur **`Lancer Les Arcs 3D.command`** (ou `python3 server.py`). L'app s'ouvre sur http://localhost:8765.
Fermez la fenêtre du Terminal pour quitter. Rien à installer ; il faut internet pour le relief, les photos, la météo et les webcams.

## Mettre à jour les pistes
Double-cliquez sur **`Mettre à jour les pistes.command`** (ou `python3 scripts/update_data.py`), puis rechargez la page.

## Sur téléphone
L'app est aussi un site (dossier `docs/`, publié avec GitHub Pages). Ouvrez https://habailleul-cmd.github.io/les-arcs-3d/ sur le téléphone, puis « Partager > Sur l'écran d'accueil ».
Avant de partir, en Wi-Fi : bouton Calques (en haut à droite) > « Enregistrer la carte » pour l'utiliser sans réseau.
Après toute modification des fichiers : `python3 scripts/build_sw.py` (fait automatiquement par la mise à jour des pistes).

## Sources
- Pistes et remontées : © contributeurs OpenStreetMap (ODbL), via OpenSkiMap
- Photos aériennes et plan : © IGN – Géoplateforme · Relief : Terrain Tiles (AWS)
- Moteur 3D : MapLibre GL JS (inclus)

## Bon à savoir
- Favoris, programme et rendez-vous sont gardés dans le navigateur ; les traces GPX ne quittent pas l'ordinateur.
- Restaurants : fiches officielles lesarcs.com et peisey-vallandry.com, OpenStreetMap pour La Plagne (`docs/js/restos-data.js`).
- Webcams : lecteurs officiels de lesarcs.com. Météo : Open-Meteo.

Aucune clé API n'est nécessaire. Les données ne remplacent ni le plan officiel ni l'affichage des pisteurs.
