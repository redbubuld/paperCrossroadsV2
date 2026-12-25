# Calculs repris de PaperNav

Copiés depuis `PaperNav/src`, sans toucher à l'original. Les tests de PaperNav sont repris avec eux.

| Calcul | Ce qu'il fait | Fichier d'origine |
|---|---|---|
| Détection des coins | Trouve les 4 coins du plan sur la photo, même avec un fond de deux couleurs | `lib/cornerdetect.js` |
| Redressement | Remet à plat une photo prise de biais | `lib/homography.js`, `lib/linalg.js` |
| Vraies proportions | Retrouve le rapport largeur / hauteur réel du papier, pour ne pas déformer le plan | `lib/homography.js` |
| Fabrication de l'image redressée | Recalcule chaque pixel, en arrière-plan | `workers/warp.worker.js` |
| Calage | 2 points : position, rotation, échelle. 4 points et plus : corrige aussi les petites déformations du papier | `lib/georef.js` |
| Conversion photo ↔ GPS | Dit où tu es sur le plan, et à quelle distance tu en es sorti | `lib/georef.js` |
| Points inversés | Détecte deux points communs échangés par erreur | `lib/georef.js` |
| Lecture du GPX | Tracés, itinéraires, points d'intérêt, noms | `lib/gpx.js` |
| Longueur et dénivelé | Longueur totale et montée, sans gonfler le chiffre avec le bruit de l'altitude | `lib/gpx.js` |
| Position sur le tracé | Distance au tracé et distance restante | `lib/gpx.js` |
| GPS et boussole | Position, précision, direction lissée, écran allumé | `lib/sensors.js` |
| Visionneuse et loupe | Zoom à deux doigts et loupe à côté du doigt pour viser juste | `ui/viewport.js` |

## Ajoutés dans la V2

| Calcul | Ce qu'il fait |
|---|---|
| Précision du calage | Compare chaque point à l'endroit prévu par les autres, et montre celui qui est mal placé |
| Calage par noms de lieux | Met d'accord les lieux lus par l'IA avec la carte, malgré les homonymes et les erreurs |
| Points gardés dans la photo d'origine | Corriger un coin ou tourner le plan ne fait plus perdre les points communs |
| Tracé modifiable | Déplacer, ajouter ou retirer un point sans abîmer le reste du GPX |

## Non repris

Comptes, mots de passe, chiffrement par compte, Premium, PayPal, Firebase, partage par QR code.
Les cartes par pays (un fichier de 755 Mo pour la Belgique) sont remplacées par des zones choisies n'importe où dans le monde.
