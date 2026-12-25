# PaperCrossRoads

Votre plan papier, avec votre position dessus. App web statique : HTML, CSS et JavaScript, sans compilation ni serveur.

## Ouvrir l'app
Elle doit être servie par une adresse web (GitHub Pages par exemple). Un double-clic sur `index.html` ne suffit pas.
Pour un essai sur un ordinateur : `python -m http.server` dans ce dossier, puis http://localhost:8000.

## Régler (`config.js`)
- `clientGoogle` : identifiant Google pour la sauvegarde Drive, pour tous les visiteurs. Vide, chacun peut coller le sien dans Réglages.
- `cafe` : lien pour offrir un café. Vide, le bouton est caché.

## Identifiant Google (une seule fois)
1. Créer un projet : https://console.cloud.google.com/projectcreate
2. Activer « Google Drive API » : https://console.cloud.google.com/apis/library/drive.googleapis.com
3. Créer un client « Application Web » : https://console.cloud.google.com/auth/clients. Origine JavaScript autorisée : l'adresse du site sans dossier, par exemple https://redbubuld.github.io
4. Rendre l'app publique : https://console.cloud.google.com/auth/audience, « Publier l'application ».
5. Coller l'identifiant client dans `config.js`. Ce n'est pas un secret. Le « code secret du client » ne sert pas : ne jamais le mettre dans l'app.

## Mettre en ligne une nouvelle version
Changer `VERSION` au début de `sw.js`. Les appareils proposent alors « Actualiser ». Tout nouveau fichier s'ajoute à la liste de `sw.js`.

## Tests
`npm test` (Node 22) vérifie les calculs : coins, redressement, calage, GPX, tracé modifiable, calage affiné, couleurs, suivi, soleil, coordonnées, rythme.

## Plan d'exemple
`exemple.zip` est ouvert par « Essayer avec un exemple ». Il n'est téléchargé qu'à ce moment-là.

## Merci à
Carte : © les contributeurs d'OpenStreetMap, VersaTiles. Contours des pays : Natural Earth. Lieux : Photon. Chemins : BRouter. Relief : Mapzen sur AWS.
Bibliothèques : MapLibre GL JS (BSD), fflate (MIT), brotli.js (MIT), heic-to (LGPL), PDF.js de Mozilla (Apache 2.0), chargé seulement pour ouvrir un PDF. Polices : Plus Jakarta Sans (OFL), Material Symbols (Apache 2.0).

## Lecture des noms (dossier lib/ocr)
- `det.onnx` et `rec.onnx` : modèles PP-OCRv6 « small » de PaddleOCR (licence Apache 2.0, https://github.com/PaddlePaddle/PaddleOCR), modifiés ici : poids réduits à 8 bits et alphabet limité aux lettres latines et grecques.
- `ort.js` et `ort.wasm` : ONNX Runtime Web 1.31.1, Microsoft (licence MIT, https://github.com/microsoft/onnxruntime).  Une seule modification : la mémoire réservée est limitée à 512 Mo (`maximum:8192`), car iOS refuse les 4 Go prévus.
- Ces fichiers ne sont pas chargés au démarrage. Ils sont gardés sur l'appareil à la première lecture.
