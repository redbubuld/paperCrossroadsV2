/* Réglages du propriétaire du site. */
export const CONFIG = {
  /* Identifiant Google (« ID client OAuth ») pour la sauvegarde Drive. Vide : le bouton Drive reste désactivé. */
  clientGoogle: '',
  /* Lien pour offrir un café. Vide : le bouton reste caché. */
  cafe: '',
  contact: 'info@papercrossroads.app',
  version: '2.5.0',
  /* Modèle de Google utilisé au départ : quota gratuit le plus large. */
  modele: 'gemini-3.5-flash-lite',
  /* Carte OpenStreetMap de VersaTiles : à l'écran, et le fichier du monde d'où viennent les pays hors ligne. */
  tuiles: 'https://tiles.versatiles.org/tiles/osm',
  polices: 'https://tiles.versatiles.org/assets/glyphs',
  monde: 'https://download.versatiles.org/osm.versatiles',
  recherche: 'https://photon.komoot.io/api/',
  chemins: 'https://brouter.de/brouter',
  altitude: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium',
};
