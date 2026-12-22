'use strict';
/* DATA - NPCs: the villagers. EVERY villager is one entry here, each in its own file (baker.js, blacksmith.js...). They extend the same Being class as the
 * animals, so you befriend them with the same heart meter (and it trains the Friendship skill).
 *   pony     the pony they are: a variety id. Village ponies have one each in js/data/ponies/villagers.js ('v_baker' ...); a character from the legends
 *            (js/data/ponies/legends.js: 'celestia', 'luna' ...) is drawn as that legend. Every villager is a pony now.
 *   look     (older, optional) [body, hairStyle, hairColour, skin, outfit, trim]: a person drawn with the player sprite, used only by a villager with no `pony`
 *   gear     (older, optional) what a person-shaped villager wears: { crown, outfit, cape }
 *   home     where they live and wander about (tiles), radius = how far they roam
 *   spot     optional: a named place of the Apple Kingdom instead (layers/appleKingdom.js: 'applejack' ...), whose position comes from the world seed;
 *            `home` is then only a stand-in. Ask npcHome(def, terrain) for where a villager really lives
 *   tastes   { loves, likes, dislikes }: items they have an opinion about when you give them a gift
 *   quests   optional: [{ id, title, text }]: plain story text shown as choices in the dialogue window. The world's real quests (steps, rewards) are in js/data/quests/ and name their villager as `giver`
 *   works    optional: the building they keep a shop in (its `shop` list is what the dialogue's Shop choice opens)
 *   talk     what they say, by friendship level: the last band whose `min` you have reached is used */
const Npcs = new Registry('npcs', { required: ['name', 'role', 'home', 'talk'], check: d => (d.pony || d.look ? null : `villager "${d.id}" needs a \`pony\` (or an older \`look\`)`) });
/** Where a villager lives: their `home`, or the Apple Kingdom spot their data names (its place depends on the world's seed). */
function npcHome(def, terrain) {
  if (def && def.kingdom && terrain && terrain.kingdoms) { const s = terrain.kingdoms.spot(def.kingdom, def.spot || 'ruler'); if (s) return s; }   // a ruler: in front of their castle
  if (def && def.spot && terrain && terrain.apple) return terrain.apple.spot(def.spot);
  return def ? def.home : null;
}
