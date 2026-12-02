/**
 * The 256-word list from spec/wordlist.txt (sha256 6a46068a…47a2). One word per byte.
 * words.test.js checks this copy against the spec file, so change the spec list first and
 * copy it here in the same order; never edit this file alone.
 */
export const WORDS = Object.freeze([
  'acorn', 'anchor', 'apple', 'apron', 'arrow', 'bacon', 'badge', 'bagel', 'bamboo', 'banjo',
  'barn', 'basket', 'beach', 'bean', 'bear', 'beaver', 'bell', 'bench', 'berry', 'bike', 'bird',
  'boat', 'bottle', 'bread', 'brick', 'bridge', 'broom', 'bubble', 'bucket', 'butter', 'button',
  'cabin', 'cactus', 'cake', 'camel', 'camera', 'candle', 'canoe', 'carpet', 'carrot', 'castle',
  'cat', 'cereal', 'cheese', 'cherry', 'chess', 'circus', 'clock', 'cloud', 'coat', 'coffee',
  'comet', 'cookie', 'cork', 'corn', 'cotton', 'cow', 'crab', 'crayon', 'crown', 'cup', 'daisy',
  'desk', 'dinner', 'dog', 'donkey', 'door', 'dragon', 'drum', 'duck', 'eagle', 'egg', 'elbow',
  'engine', 'falcon', 'fence', 'ferry', 'fiddle', 'finger', 'fish', 'flag', 'flower', 'flute',
  'forest', 'fork', 'fox', 'frog', 'garden', 'garlic', 'ginger', 'globe', 'glove', 'goat', 'grape',
  'gravy', 'guitar', 'hammer', 'harbor', 'harp', 'hat', 'helmet', 'hill', 'honey', 'horse',
  'house', 'igloo', 'island', 'jacket', 'jam', 'jelly', 'jungle', 'kayak', 'kettle', 'key', 'kite',
  'kitten', 'koala', 'ladder', 'lake', 'lamp', 'lemon', 'lion', 'lizard', 'llama', 'locket',
  'magnet', 'mango', 'maple', 'marble', 'meadow', 'melon', 'meteor', 'mirror', 'mitten', 'monkey',
  'moon', 'moose', 'motor', 'muffin', 'napkin', 'needle', 'nest', 'noodle', 'nutmeg', 'ocean',
  'olive', 'onion', 'orange', 'otter', 'owl', 'oyster', 'paddle', 'panda', 'paper', 'parrot',
  'peach', 'peanut', 'pebble', 'pencil', 'pepper', 'piano', 'pickle', 'picnic', 'pigeon', 'pillow',
  'pilot', 'pirate', 'pizza', 'planet', 'plum', 'pocket', 'pony', 'potato', 'puppy', 'puzzle',
  'quilt', 'rabbit', 'radio', 'raisin', 'raven', 'ribbon', 'river', 'robin', 'robot', 'rocket',
  'rope', 'ruler', 'saddle', 'salad', 'salmon', 'sandal', 'saucer', 'scarf', 'shell', 'ship',
  'shovel', 'silver', 'skate', 'sled', 'snail', 'snow', 'soap', 'sock', 'sponge', 'spoon',
  'sprout', 'stamp', 'star', 'statue', 'stove', 'sugar', 'summer', 'sunset', 'swan', 'table',
  'taco', 'teacup', 'teapot', 'ticket', 'tiger', 'toast', 'tomato', 'tooth', 'towel', 'tower',
  'tractor', 'train', 'tree', 'trolley', 'trumpet', 'tuba', 'tulip', 'turkey', 'turtle', 'unicorn',
  'valley', 'vanilla', 'velvet', 'violin', 'volcano', 'waffle', 'wagon', 'wallet', 'walnut',
  'walrus', 'water', 'whale', 'wheel', 'whistle', 'window', 'winter', 'wizard', 'wolf', 'yarn',
  'yogurt', 'zebra',
]);

const INDEX = new Map(WORDS.map((word, i) => [word, i]));

/** @param {Uint8Array} bytes @returns {string[]} */
export function toWords(bytes) {
  return Array.from(bytes, (b) => WORDS[b]);
}

/**
 * Bytes for spoken words. Accepts any case and extra spaces; returns null if a word is unknown.
 * @param {string[] | string} words
 * @returns {Uint8Array | null}
 */
export function fromWords(words) {
  const list = typeof words === 'string' ? words.trim().toLowerCase().split(/[\s,.-]+/).filter(Boolean) : words;
  const out = new Uint8Array(list.length);
  for (let i = 0; i < list.length; i++) {
    const index = INDEX.get(String(list[i]).toLowerCase());
    if (index === undefined) return null;
    out[i] = index;
  }
  return out;
}

/** Words that start with what was typed so far, for gentle autocomplete. */
export function suggest(prefix, limit = 6) {
  const p = prefix.trim().toLowerCase();
  if (!p) return [];
  return WORDS.filter((w) => w.startsWith(p)).slice(0, limit);
}
