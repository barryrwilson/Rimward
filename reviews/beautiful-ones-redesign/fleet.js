import { buildSmallConcept } from './small-concepts.js';
import { buildLargeConcept } from './large-concepts.js';

export const SHIP_CLASSES = [
  {
    id: 'light',
    role: 'Light · Young Wayfinder',
    replaces: 'Replaces Glassfin (ribbonfish)',
    options: {
      a: {
        key: 'a',
        name: 'Spore-Loom',
        archetype: 'Helical seedpod & tri-radial spore-sails',
        description: 'A spiraling botanical seed-vessel with a twisted living nucleus and three asymmetric helical gossamer sails arranged in 120-degree tri-radial symmetry instead of bilateral wings.',
        highlights: [
          'Tri-radial spiraling spore-sails break away from aircraft and fish silhouettes completely.',
          'Fluted bone-ivory leading spars frame veined iridescent membranes with drifting pollen tendrils.',
          'A softly pulsing violet-amber embryonic core glows within the twisted anterior cleft.',
        ],
      },
      b: {
        key: 'b',
        name: 'Nautilus Harp',
        archetype: 'Open coral-bone lyre & suspended organ',
        description: 'A sculpted twin-arched calcareous wishbone enclosing genuine negative space, suspending a floating bioluminescent organ bridged by taut veined harp-membranes and glowing trabeculae.',
        highlights: [
          'Open negative-space lyre silhouette reads immediately at thumbnail distance.',
          'Upper and lower bone ribs weave together through glowing violet vascular webbing.',
          'Forward antler-like sensory horns and trailing resonance filaments give an unmistakable alien grace.',
        ],
      },
    },
  },
  {
    id: 'ace',
    role: 'Ace · Swift-Bonded Hunter',
    replaces: 'Replaces Needlewake (reef squid)',
    options: {
      a: {
        key: 'a',
        name: 'Thorn-Cilia',
        archetype: 'Tri-blade siphonophore dart',
        description: 'A needle-prowed predatory xenobiological dart organized around three swept-back sickle bone keels with pierced negative-space cutouts, crackling cyan nerve-lattices, and trailing whip-cilia.',
        highlights: [
          'Three swept-back organic sickle blades create a predatory silhouette from every angle.',
          'Pierced cartilage frames expose bioluminescent nerve lattices along the velocity path.',
          'Trailing whip-cilia and tensioned violet membranes convey effortless high-speed agility.',
        ],
      },
      b: {
        key: 'b',
        name: 'Gossamer Scythe',
        archetype: 'Asymmetric split-tusk spore-glider',
        description: 'Two sinuous, asymmetrically curved bone tusks bridged by glowing violet vascular webbing, carrying a sweeping dominant scythe-wing and counter-balanced starboard blade.',
        highlights: [
          'Deliberate biological asymmetry makes the hull feel grown rather than manufactured.',
          'Split twin-tusk bow cradles a pulsing slipstream organ inside open glowing trabeculae.',
          'Scalloped veined gossamer wings sweep back like alien botanical blades.',
        ],
      },
    },
  },
  {
    id: 'cutter',
    role: 'Cutter · Social Guardian',
    replaces: 'Replaces Blue Pilgrim (sea slug)',
    options: {
      a: {
        key: 'a',
        name: 'Chalice-Kin',
        archetype: 'Six-petaled blooming calyx cradle',
        description: 'A living six-petaled coral-bone blossom oriented along the flight axis, cupping a warm glowing sanctuary pearl inside thick sculpted guard petals anchored by a braided three-strand tail.',
        highlights: [
          'Six gently breathing bone-and-flesh petals radiate protection and rescue without teeth or menace.',
          'Warm amber-violet sanctuary heart sits visibly cradled inside the open floral calyx.',
          'Braided three-strand muscular tail and stabilizer veils complete a wholly non-terrestrial guardian form.',
        ],
      },
      b: {
        key: 'b',
        name: 'Aurelia Ring',
        archetype: 'Toroidal symbiont wreath & veils',
        description: 'A tilted living toroidal bone-and-flesh wreath with a true open eye, bridged by three webbed vascular spokes suspending a central rotating prism-organ and trailing twin gossamer veils.',
        highlights: [
          'Open toroidal ring silhouette stands apart from every other ship class in the fleet.',
          'Double intertwined calcareous rings and webbed nerve spokes feel grown as one colony.',
          'Sweeping twin trailing veils and forward coral feeler-trees establish clear direction of travel.',
        ],
      },
    },
  },
  {
    id: 'heavy',
    role: 'Heavy · Shieldback Defender',
    replaces: 'Replaces Velvet Bastion (cuttlefish)',
    options: {
      a: {
        key: 'a',
        name: 'Ossuary Shell',
        archetype: 'Radiolarian bone-bastion & vascular vaults',
        description: 'A massive, broad-shouldered radiolarian bone fortress: five heavy fluted calcareous buttress arches vault over recessed violet vascular webbing, flanked by thick bone-rimmed stabilizer lobes and prow horns.',
        highlights: [
          'Layered calcareous bone arches over glowing trabeculae channel the faction hero-art language.',
          'Heavy muscular core and wide bone-rimmed stabilizer lobes read instantly as tank-class mass.',
          'Calcified forward horn-crests and deep ventral heart-vault project calm, immovable authority.',
        ],
      },
      b: {
        key: 'b',
        name: 'Bivalve Crucible',
        archetype: 'Clamped spiral seed-valves & glowing mantle',
        description: 'Two massive, spiral-fluted calcareous seed-valves clamping around a bulging, bioluminescent indigo-magenta mantle that breathes visibly through the luminous equatorial seam.',
        highlights: [
          'Twin fluted bone shells breathe gently apart over a glowing living seam.',
          'Heavy coral-ribbed flank shields and pulsing aft bladders convey dense defensive weight.',
          'Asymmetric coiled stern umbos and peeking prow filaments eliminate any plated-armor read.',
        ],
      },
    },
  },
  {
    id: 'frigate',
    role: 'Frigate · Elder Guardian',
    replaces: 'Replaces Cathedral (jellyfish)',
    options: {
      a: {
        key: 'a',
        name: 'Coral Spire',
        archetype: 'Vaulted bone-cathedral & sanctuary globes',
        description: 'An ancient, elongated living cathedral of six vaulted calcareous rib-arches spanning an open nave that suspends three glowing sanctuary globes along a luminous spinal nerve conduit.',
        highlights: [
          'True open-ribbed gothic xenobiology reveals three pulsing sanctuary globes inside the hull.',
          'Twin layered tiers of sweeping gossamer sails give majestic capital-ship presence.',
          'Ancient branching coral-antler prow crown and trailing nerve filaments read immediately as an elder.',
        ],
      },
      b: {
        key: 'b',
        name: 'Siphon Chain',
        archetype: 'Articulated colonial siphonophore leviathan',
        description: 'A true colonial super-organism: a grand bone-hooded matriarch prow leading four linked, undulating zooid segments along a coiled glowing nerve-trunk, each sprouting paired sail-fronds.',
        highlights: [
          'Five articulated colonial segments wave gently in sequence along a braided nerve-spine.',
          'Open intervals between living zooids create a striking, unmistakable elongated silhouette.',
          'Paired sail-fronds and hanging sensor curtains convey a traveling living community.',
        ],
      },
    },
  },
  {
    id: 'freighter',
    role: 'Freighter · Living Carrier',
    replaces: 'Replaces Orchard (reef leviathan)',
    options: {
      a: {
        key: 'a',
        name: 'Spore-Ark',
        archetype: 'Terraced mycelial seed-bearer',
        description: 'A titanic living carrier cradling six massive translucent amber-and-teal embryonic cargo pods inside heavy flank bone rib-cradles, crowned along its spine by towering terraced fungal shelf-canopies.',
        highlights: [
          'Six huge glowing embryonic cargo pods held in flank bone ribs communicate carrier function at a glance.',
          'Five sculpted terraced mycelial shelf-canopies with glowing gill rings define a monumental skyline.',
          'Colossal veined glide-veils and prow antler-grove anchor the vessel as a living migration ark.',
        ],
      },
      b: {
        key: 'b',
        name: 'Root-Atoll',
        archetype: 'Hollow braided ring-barge & biosphere dome',
        description: 'A monumental floating archipelago: an elongated braided root-and-bone atoll ring framing an open ventral sanctuary lagoon, vaulted by soaring arches over a glowing coral-forest biosphere dome and tethered seed-buoys.',
        highlights: [
          'Open braided ring-barge architecture breaks completely from conventional freighter boxes.',
          'Soaring bone arches suspend a massive central biosphere dome crowned with coral spires.',
          'Four tethered satellite seed-buoys drift beneath the ventral lagoon on luminous umbilicals.',
        ],
      },
    },
  },
];

export function buildRedesignConcept(classId, optionKey) {
  if (['light', 'ace', 'cutter'].includes(classId)) {
    return buildSmallConcept(classId, optionKey);
  }
  return buildLargeConcept(classId, optionKey);
}
