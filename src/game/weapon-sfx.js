/**
 * Pure weapon & combat impact SFX routing tables and helpers.
 * DOM-free, zero-per-frame allocations.
 */

export const WEAPON_SFX_FAMILIES = Object.freeze([
  'energy',
  'beam',
  'plasma',
  'kinetic',
  'rail',
  'flak',
  'disruptor',
  'emp',
  'missile',
  'torpedo',
  'swarm',
  'mine',
  'tractor',
  'turret',
  'turret_pd',
  'turret_kinetic',
  'psionic',
  'mining',
]);

const WEAPON_SFX_SET = new Set(WEAPON_SFX_FAMILIES);

export const MIN_GAP_BY_FAMILY = Object.freeze({
  energy: 0.055,
  beam: 0.11,
  plasma: 0.08,
  kinetic: 0.045,
  rail: 0.08,
  flak: 0.055,
  disruptor: 0.08,
  emp: 0.08,
  missile: 0.08,
  torpedo: 0.08,
  swarm: 0.028,
  mine: 0.08,
  tractor: 0.18,
  turret: 0.045,
  turret_pd: 0.028,
  turret_kinetic: 0.045,
  psionic: 0.08,
  mining: 0.11,
});

export function resolveWeaponSfxFamily(ev) {
  const fam = typeof ev?.family === 'string' ? ev.family : '';
  if (fam === 'cannon') return 'energy';
  if (WEAPON_SFX_SET.has(fam)) return fam;

  const wpn = typeof ev?.weapon === 'string' ? ev.weapon : '';
  if (wpn === 'cannon') return 'energy';
  if (WEAPON_SFX_SET.has(wpn)) return wpn;
  return 'energy';
}

export function sizeScaleForMod(modId) {
  if (typeof modId !== 'string' || !modId) return 1.0;
  if (/_l\d*$|^wpn_.*_l/i.test(modId)) return 0.82;
  if (/_m\d*$|^wpn_.*_m/i.test(modId)) return 0.92;
  return 1.0;
}

export function resolveImpactKind(ev, isPlayer) {
  const shielded = ev?.shielded === true;
  if (isPlayer) return shielded ? 'player_shield' : 'player_hull';
  return shielded ? 'npc_shield' : 'npc_hull';
}

export function resolveShieldBreakKind(ev) {
  return {
    layer: ev?.layer === 'shell' ? 'shell' : 'screen',
    isPlayer: ev?.player === true || ev?.actor === 'player',
  };
}
