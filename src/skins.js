// The skin catalogue. Artwork lives in assets/skins:
//   <id>.png      transparent cutout (hero, phones, film)
//   sm/<id>.png   small cutout for cards and lists
//   <id>.jpg      the original picture with its background (detail sheet)
// hx/hy: where the face sits inside the cutout (0..1 from the left / bottom),
// used for speech bubbles, dizzy stars and slipper aim.
// bust: the picture is cut off at the waist or chest, so its lower edge is
// tucked behind the phone sheet instead of standing on it.
export const SKINS = [
  { id: 'drifter', name: 'Volt Drifter', rarity: 'Legendary', series: 'Neon District', release: '2026-11-21', price: 2000, stars: 5, line: 'Lights up!', accent: '#1fd2d6', hx: 0.52, hy: 0.9, bust: false,
    bio: 'A long teal coat stitched with patches, light up soles and goggles that glow when the beat drops.' },
  { id: 'kitwire', name: 'Kitwire', rarity: 'Epic', series: 'Neon District', release: '2026-10-30', price: 1500, stars: 5, line: 'Hello, human.', accent: '#2cc3e0', hx: 0.5, hy: 0.8, bust: true,
    bio: 'Hood up, ears on. A stealth suit with neon trim, a strap of gadgets and a tail that never sits still.' },
  { id: 'azure', name: 'Azure Rush', rarity: 'Epic', series: 'Street Glass', release: '2026-08-14', price: 1200, stars: 5, line: 'Too fast?', accent: '#2f86ff', hx: 0.56, hy: 0.9, bust: false,
    bio: 'Electric blue hair, a gold headband and a zip hoodie built for the last circle.' },
  { id: 'courier', name: 'Night Courier', rarity: 'Legendary', series: 'Night Signal', release: '2026-09-19', price: 2200, stars: 5, line: 'Evening.', accent: '#4aa6e0', hx: 0.38, hy: 0.84, bust: true,
    bio: 'A heavy coat, one glowing eye and a small cat who handles the threats. Deliveries after dark only.' },
  { id: 'ridge', name: 'Ridge Operator', rarity: 'Rare', series: 'Vanguard', release: '2025-11-08', price: 800, stars: 4, line: 'Copy that!', accent: '#7fc4e8', hx: 0.5, hy: 0.8, bust: true,
    bio: 'Radio on, cap low. A field operator with a headset, a fang charm and pouches for everything.' },
  { id: 'gilded', name: 'Gilded Hand', rarity: 'Legendary', series: 'Gold Standard', release: '2026-06-12', price: 2400, stars: 5, line: 'Pure gold.', accent: '#e8b64a', hx: 0.42, hy: 0.92, bust: false,
    bio: 'Sharp vest, sharper tattoos and two hands dipped in gold. Everything he touches turns to loot.' },
  { id: 'glacier', name: 'Glacier Fang', rarity: 'Epic', series: 'Polar Code', release: '2026-12-18', price: 1800, stars: 5, line: 'Stay frosty.', accent: '#3fc0e8', hx: 0.36, hy: 0.76, bust: true, availability: 'Pre order',
    bio: 'An ice blue mask, a dark hood and armour that looks carved from a frozen lake. Drops this month.' },
  { id: 'void', name: 'Void Reaper', rarity: 'Legendary', series: 'Night Signal', release: '2026-10-31', price: 2000, stars: 5, line: 'Boo.', accent: '#7b6cff', hx: 0.5, hy: 0.9, bust: true,
    bio: 'Purple plates veined with shadow and a hood with nothing inside. Leaves smoke wherever it walks.' },
  { id: 'carbon', name: 'Carbon Scout', rarity: 'Rare', series: 'Vanguard', release: '2025-07-04', price: 950, stars: 4, line: 'Scout ready.', accent: '#2f6bff', hx: 0.4, hy: 0.9, bust: true,
    bio: 'Night vision lenses, a carbon chest plate and racing stripes for the drop in.' },
  { id: 'wraith', name: 'Sand Wraith', rarity: 'Epic', series: 'Dune Rider', release: '2026-04-02', price: 1400, stars: 5, line: 'Sand in my boots.', accent: '#e0b070', hx: 0.42, hy: 0.84, bust: true,
    bio: 'A white desert hood, a silver mask and gold banded sleeves. Arrives with the storm.' },
  { id: 'warden', name: 'Frost Warden', rarity: 'Rare', series: 'Polar Code', release: '2026-01-20', price: 900, stars: 4, line: 'Hold the line.', accent: '#5a8cff', hx: 0.46, hy: 0.82, bust: true,
    bio: 'A blue hood, a carved battle mask and a sleeveless vest. Quiet, cold and very patient.' },
  { id: 'ironveil', name: 'Iron Veil', rarity: 'Epic', series: 'Polar Code', release: '2026-02-27', price: 1300, stars: 5, line: 'No mercy.', accent: '#4f86e8', hx: 0.46, hy: 0.74, bust: true,
    bio: 'Slicked back hair, a steel jaw guard and a robe of quilted blue silk with a glowing crest.' },
  { id: 'flynight', name: 'Flynight', rarity: 'Legendary', series: 'Signature', release: '2026-05-09', price: 1800, stars: 5, line: 'Fly by night!', accent: '#45d6d9', hx: 0.46, hy: 0.7, bust: true,
    bio: 'The signature look: a white cap, a printed mask, a patched leather jacket and a bat on the back.' }
].map((s) => ({ type: 'Outfit', availability: 'Shop now', ...s, cut: `assets/skins/${s.id}.png`, thumb: `assets/skins/sm/${s.id}.png`, art: `assets/skins/${s.id}.jpg` }));

export const byId = Object.fromEntries(SKINS.map((s) => [s.id, s]));
