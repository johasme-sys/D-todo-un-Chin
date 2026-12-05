// Catálogo independiente de recompensas por donación.
// Este archivo no depende de la tienda y nunca define precios de compra.
const restrictedDonationPrize = (prize) => Object.freeze({
  ...prize,
  soloDonantes: true,
  noEnTienda: true,
  noSeVende: true,
  isRestricted: true,
});

export const PREMIOS_DONANTES = Object.freeze([
  restrictedDonationPrize({
    id: 'arcoiris-vivo', nombre: 'Arcoíris Vivo', clase: 'nick-arcoiris-vivo', nivel: 1, categoria: 'nick',
  }),
  restrictedDonationPrize({
    id: 'sonido-entrada-vip', nombre: 'Sonido Entrada VIP', clase: 'sonido-entrada-vip', nivel: 1, categoria: 'sonido', sound: 'vip',
  }),
  restrictedDonationPrize({
    id: 'corona-vip', nombre: 'Corona VIP Donante', clase: 'nick-corona-vip', nivel: 2, categoria: 'nick',
  }),
  restrictedDonationPrize({
    id: 'fuego-donante', nombre: 'Fuego Donante', clase: 'nick-fuego', nivel: 2, categoria: 'nick',
  }),
  restrictedDonationPrize({
    id: 'marco-corazones', nombre: 'Marco Corazones', clase: 'marco-corazones', nivel: 2, categoria: 'marco',
  }),
  restrictedDonationPrize({
    id: 'diamante', nombre: 'Diamante Donante', clase: 'nick-diamante', nivel: 3, categoria: 'nick',
  }),
  restrictedDonationPrize({
    id: 'galaxia', nombre: 'Nick Galaxia Donante', clase: 'nick-galaxia', nivel: 3, categoria: 'nick',
  }),
  restrictedDonationPrize({
    id: 'marco-fuego-vip', nombre: 'Marco Fuego VIP', clase: 'marco-fuego-vip', nivel: 3, categoria: 'marco',
  }),
  restrictedDonationPrize({
    id: 'marco-neon-reina', nombre: 'Marco Neón Reina', clase: 'marco-neon-reina', nivel: 3, categoria: 'marco',
  }),
  restrictedDonationPrize({
    id: 'sonido-beso-vip', nombre: 'Sonido Beso VIP', clase: 'sonido-beso-vip', nivel: 3, categoria: 'sonido', sound: 'beso',
  }),
  restrictedDonationPrize({
    id: 'sonido-lluvia-monedas', nombre: 'Sonido Lluvia de Monedas', clase: 'sonido-lluvia-monedas', nivel: 3, categoria: 'sonido', sound: 'monedas',
  }),
]);

export const PREMIOS_DONANTES_NIVELES = Object.freeze({
  1: Object.freeze({
    nombre: 'NIVEL 1 · DONA POQUITO',
    donacionesMinimas: 1,
    premioIds: Object.freeze(['arcoiris-vivo', 'sonido-entrada-vip']),
  }),
  2: Object.freeze({
    nombre: 'NIVEL 2 · DONA MEDIO',
    donacionesMinimas: 3,
    premioIds: Object.freeze(['corona-vip', 'fuego-donante', 'marco-corazones']),
  }),
  3: Object.freeze({
    nombre: 'NIVEL 3 · DONA MUCHO / VIP',
    donacionesMinimas: 5,
    premioIds: Object.freeze(['diamante', 'galaxia', 'marco-fuego-vip', 'marco-neon-reina', 'sonido-beso-vip', 'sonido-lluvia-monedas']),
  }),
});

export const DONOR_PRIZE_BY_ID = Object.freeze(Object.fromEntries(
  PREMIOS_DONANTES.map((prize) => [prize.id, prize])
));

// Compatibilidad con versiones anteriores del catálogo.
export const premiosDonantes = PREMIOS_DONANTES;
