# PaperCrossRoads

Votre plan papier, avec votre position dessus. App web statique : HTML, CSS et JavaScript, sans compilation ni serveur.

## Ouvrir l'app
Elle doit être servie par une adresse web (GitHub Pages par exemple). Un double-clic sur `index.html` ne suffit pas.
Pour un essai sur un ordinateur : `python -m http.server` dans ce dossier, puis http://localhost:8000.

## Régler (`config.js`)
- `clientGoogle` : identifiant Google pour la sauvegarde Drive. Vide, le bouton reste désactivé.
- `cafe` : lien pour offrir un café. Vide, le bouton est caché.

## Mettre en ligne une nouvelle version
Changer `VERSION` au début de `sw.js`. Les appareils proposent alors « Actualiser ». Tout nouveau fichier s'ajoute à la liste de `sw.js`.

## Tests
`npm test` (Node 22) vérifie les calculs : coins, redressement, calage, GPX, tracé modifiable, calage affiné, trait, suivi.

## Plan d'exemple
`exemple.zip` est ouvert par « Essayer avec un exemple ». Il n'est téléchargé qu'à ce moment-là.

## Merci à
Carte : © les contributeurs d'OpenStreetMap, VersaTiles. Contours des pays : Natural Earth. Lieux : Photon. Chemins : BRouter. Relief : Mapzen sur AWS.
Bibliothèques : MapLibre GL JS (BSD), fflate (MIT), brotli.js (MIT), heic-to (LGPL). Polices : Plus Jakarta Sans (OFL), Material Symbols (Apache 2.0).
