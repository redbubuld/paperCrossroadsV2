# PaperCrossRoads : règles de logique à respecter dans le code

Relevées en relisant la mockup le 25/12/2026. Vérifiées dans l'app le 25/12/2026.

## Plans
- Tous les écrans lisent le même plan : titre, longueur, tracé, points d'intérêt.
- Le plan est gardé dès que la photo est prise. S'il n'est pas fini, la liste dit « Calage à finir » ou « À vérifier » et le rouvre au bon endroit.
- Deux plans ne portent jamais le même nom : le deuxième devient « Nom (2) ».
- Changer la photo garde le plan et son GPX, mais le calage est à refaire.
- Bouger un coin ou tourner le plan garde les points communs : ils sont notés dans la photo d'origine et suivent le plan.
- Des coins réglés à la main ne sont plus changés par l'IA.
- « Corriger le calage » reprend les points déjà placés.

## Actions
- Une action n'apparaît que si elle a un sens : pas de calage, de transparence ni de KMZ sans photo, pas de partage GPX sans GPX, pas d'action IA sans clé.
- « Retour » ne tourne jamais en rond et ne repasse pas par l'appareil photo ni par l'écran d'attente de l'IA.
- Supprimer un plan le met dans la corbeille. La vider demande une confirmation et ne touche pas aux autres plans.

## Google
- Le compte Drive et la clé IA sont indépendants : rien, l'un, l'autre ou les deux.
- Aucun message Drive si Drive n'est pas connecté.
- Retirer la clé ou Drive ne supprime rien : le trait déjà détaché et les plans restent.
- IA en échec, quota atteint ou pas de réseau : la photo est gardée, et on peut réessayer ou continuer à la main.
- L'IA ne remplace jamais un GPX ajouté par l'utilisateur.

## Terrain et hors ligne
- Sans position GPS, ne pas afficher de précision ni de distance restante.
- La carte autour du plan se télécharge avec le plan (réglable). Si elle manque hors ligne, le dire.
- Les fonctions qui demandent le réseau sont désactivées et expliquées : recherche de lieu, suivi des chemins, IA, connexion à Drive.

## Éditeur
- Le tracé est gardé tout seul dans « Mes plans » dès le deuxième point, et se rouvre dans l'éditeur.
- Un point d'intérêt n'est pas un point du tracé. « Annuler » marche pour les deux.
- PDF et GPX portent sur le tracé ouvert, et restent désactivés tant qu'il est vide.
- Un export de tous les plans doit pouvoir être repris dans l'app.
