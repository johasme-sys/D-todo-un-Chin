// Efectos reservados y separados del catálogo de la tienda.
import { PREMIOS_DONANTES, premiosDonantes } from './premios-donantes.js';

export { PREMIOS_DONANTES, premiosDonantes };

export const EFECTOS_RESTRINGIDOS = Object.freeze({
  nickArcoirisVivo: Object.freeze({
    id: 'nick-arcoiris-vivo',
    name: 'Nick Arcoíris Vivo',
    isRestricted: true,
    soloDonacion: true,
    noEnTienda: true,
  }),
  marcoLucesAdmin: Object.freeze({
    id: 'marco-luces-admin',
    name: 'Marco de luces de admin',
    isRestricted: true,
    soloAdmin: true,
    noEnTienda: true,
  }),
});

const RESTRICTED_IDS = new Set([
  ...Object.values(EFECTOS_RESTRINGIDOS).map((effect) => effect.id),
  ...PREMIOS_DONANTES.flatMap((effect) => [effect.id, effect.clase]),
]);

export function isRestrictedEffect(item) {
  if (!item) return false;
  const id = String(item.id || '');
  const effectClass = String(item.clase || item.className || '');
  return item.isRestricted === true || item.soloDonantes === true
    || item.noEnTienda === true || RESTRICTED_IDS.has(id)
    || RESTRICTED_IDS.has(effectClass);
}
