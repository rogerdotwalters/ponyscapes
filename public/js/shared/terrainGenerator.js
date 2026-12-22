'use strict';
/* SHARED - procedural terrain from LAYERED Perlin noise, tuned for land.
 *
 *   continents  (very low frequency)  decide where big landmasses and seas are
 *   hills       (medium)              bends coastlines, raises highlands
 *   detail      (high)                roughens shores and rock edges
 *   + a constant LAND_BIAS and the village's influence lift everything toward land, so water is the exception:
 *     lakes, bays and the odd sea, not the default.
 *   moisture / forest / patch noise decide grass vs dirt and where trees cluster.
 *
 * Where the land ENDS is the zone layer's business (layers/zoneLayer.js): this generator makes the land inside each zone.
 *
 * tile(tx, ty) is a PURE function of the seed and the coordinates, which is what lets chunks be generated in any
 * order, discarded, and regenerated identically on the client and the server. */
const TERRAIN = Object.freeze({
  continentScale: 1 / 85, hillScale: 1 / 28, detailScale: 1 / 15,           // (half the old scales: a half-size map keeps the same mix of lakes, coasts and hills)
  weight: Object.freeze({ continent: 0.58, hills: 0.28, detail: 0.14 }),
  contrast: 1.9,                  // stretches the layered noise so coasts and highlands have real range
  landBias: 0.0,                  // pushes the world toward land (seaLevel is calibrated against it)
  seaLevel: -0.15, wadeBand: 0.06, beachWidth: 0.04, rockLevel: 0.26,    // deep water below seaLevel - wadeBand, a wadeable shallow band up to seaLevel
  dryMoisture: -0.2, wetMoisture: 0.22, forestScore: 0.07,
  clayBand: 0.10, clayMoisture: 0.0, clayPatch: 0.1,
  treeBase: 0.012, treeMax: 0.40,
  /* TREES GROW IN GROVES: a slow noise (groveScale tiles across) decides where a bunch stands. Inside one the old density is multiplied by groveBoost (never past
   * groveMax); between them only loneFactor of it is left, so a tree on its own is rare. groveLo..groveHi is how far into the noise a grove fades in (soft edges, so
   * a bunch thins out at its rim); groveWet pushes the noise up where the old density was high, so forests have more and bigger groves than meadows. */
  groveScale: 10, groveLo: 0.2, groveHi: 0.38, groveWet: 0.6, groveBoost: 6, groveMax: 0.4, loneFactor: 0.02
});

const VILLAGE_LAND_LIFT = 1.2;
const WALL_LAND_LIFT = 1.7, WALL_LAND_REACH = 16;     // the ground rises toward every cliff wall (so a lake or the sea never floods a gateway's approach)

class TerrainGenerator {
  constructor(seed) {
    this.seed = seed | 0;
    this.continents = new PerlinNoise(this.seed + 101);
    this.hills = new PerlinNoise(this.seed + 202);
    this.detail = new PerlinNoise(this.seed + 303);
    this.moistureNoise = new PerlinNoise(this.seed + 404);
    this.forestNoise = new PerlinNoise(this.seed + 505);
    this.patchNoise = new PerlinNoise(this.seed + 606);
    this.rockNoise = new PerlinNoise(this.seed + 707);
    this.clayNoise = new PerlinNoise(this.seed + 808);
    this.groveNoise = new PerlinNoise(this.seed + 909);
    this.layers = new WorldLayers(this, this.seed);                         // zones, biomes, dungeons: each its own class
    this.caveSites = new CaveSites(this, this.layers.rings);                // hand-made cliffs and cave mouths, stamped on top of the land (layers/caveSites.js)
    this.apple = this.layers.apple;                                              // the Apple Kingdom, placed in the Orchard (layers/appleKingdom.js)
    this.kingdoms = this.layers.kingdoms; this.kingdoms.stamps = this.caveSites;   //   (a kingdom steps round a land's set piece)                                        // the kingdoms of the other lands (layers/kingdoms.js)
    this.highways = this.layers.highways;                                        // the roads between the towns (layers/highways.js)
  }

  /** Natural terrain height in roughly [-1, 1]; below seaLevel is water. */
  elevation(tx, ty) {
    const T = TERRAIN, w = T.weight;
    const continent = this.continents.fractal(tx * T.continentScale, ty * T.continentScale, 4);
    const hills = this.hills.fractal(tx * T.hillScale, ty * T.hillScale, 3);
    const detail = this.detail.fractal(tx * T.detailScale, ty * T.detailScale, 2);
    const layered = w.continent * continent + w.hills * hills + w.detail * detail;
    return T.contrast * layered + T.landBias;
  }

  // the everyday biomes (meadow / forest / wetland / dry) sweep across much larger areas than the first version
  moisture(tx, ty) { return this.moistureNoise.fractal(tx / 110, ty / 110, 3); }
  forestiness(tx, ty) { return this.forestNoise.fractal(tx / 50, ty / 50, 2); }

  /** Final ground type of a tile: the land, with the cliff / cave stamps laid over it. */
  tile(tx, ty) {
    const stamped = this.caveSites.tileAt(tx, ty);
    return stamped >= 0 ? stamped : this.baseTile(tx, ty);
  }

  /** The solid thing standing on a tile: a hill / cave mouth stamp, else the cliff wall round a zone (as tall as a ridge or a bluff). OBJ.NONE for open ground. */
  objAt(tx, ty) {
    const stamped = this.caveSites.objAt(tx, ty);
    if (stamped !== OBJ.NONE) return stamped;
    return this.layers.zones.kindAt(tx, ty) === ZONE_KIND.WALL ? (hash3(this.seed, tx, ty, 95) < 0.45 ? OBJ.CLIFF2 : OBJ.CLIFF3) : OBJ.NONE;
  }
  /** Nothing wild grows here: the village's yards and streets, the Apple Kingdom's plot. */
  noGrowth(tx, ty) { return Village.blocksTrees(tx, ty) || this.apple.blocks(tx, ty) || this.kingdoms.blocks(tx, ty) || this.nearRoad(tx, ty); }
  /** A road tile or the tiles beside one (kept clear of trees and stones). */
  nearRoad(tx, ty) { const H = this.highways; return H.has(tx, ty) || H.has(tx + 1, ty) || H.has(tx - 1, ty) || H.has(tx, ty + 1) || H.has(tx, ty - 1); }
  /** Is this tile part of a gateway (kept clear: nothing grows, lives or is dropped there)? */
  isGate(tx, ty) { return this.layers.zones.kindAt(tx, ty) === ZONE_KIND.GATE; }

  /** The generated land before any stamp is laid over it. */
  baseTile(tx, ty, towns = true) {        // (towns false: the land before the kingdoms and the roads, which the stamps are placed on first)
    const forced = Village.tile(tx, ty);
    if (forced >= 0) return forced;
    if (towns && this.highways.has(tx, ty)) return TILE.STONE;                            // a road between the towns (over water it is a causeway; never inside a town's plot)
    const farm = this.apple.tile(tx, ty);                                        // the Apple Kingdom's plot (layers/appleKingdom.js)
    if (farm >= 0) return farm;
    const royal = towns ? this.kingdoms.tile(tx, ty) : -1;                                    // a kingdom's plot (layers/kingdoms.js)
    if (royal >= 0) return royal;
    return this.landTile(tx, ty);
  }
  /** The land itself, before any town or road is laid on it (the roads are found over this). */
  landTile(tx, ty) {
    const kind = this.layers.zones.kindAt(tx, ty);                              // the zones' own ground: cliff walls, gateways, the sea round the map
    if (kind !== ZONE_KIND.LAND) return kind === ZONE_KIND.WALL ? TILE.STONE : kind === ZONE_KIND.GATE ? TILE.DIRT : TILE.WATER;
    const T = TERRAIN, e = this.elevation(tx, ty);
    const wd = this.layers.zones.wallDistance(tx, ty), shore = e + VILLAGE_LAND_LIFT * Village.influence(tx, ty) + (wd < WALL_LAND_REACH ? WALL_LAND_LIFT * (1 - wd / WALL_LAND_REACH) : 0);          // the village is lifted out of the sea, not turned into rock
    if (shore < T.seaLevel - T.wadeBand) return TILE.WATER;
    if (shore < T.seaLevel) return TILE.SHALLOW;
    if (shore < T.seaLevel + T.beachWidth) return TILE.SAND;
    if (e > T.rockLevel && Village.influence(tx, ty) < 0.5 && this.rockNoise.fractal(tx / 16, ty / 16, 3) > 0.02) return TILE.STONE;   // highlands break into outcrops (never inside the village: its paving is the only stone there)
    const moisture = this.moisture(tx, ty);
    // clay flats: damp low ground just inland of the beaches, in patches
    if (shore < T.seaLevel + T.beachWidth + T.clayBand && moisture > T.clayMoisture && this.clayNoise.fractal(tx / 11, ty / 11, 2) > T.clayPatch) return TILE.CLAY;
    if (moisture < T.dryMoisture && this.patchNoise.fractal(tx / 8, ty / 8, 2) > 0.05) return TILE.DIRT;
    return TILE.GRASS;
  }

  /** Does a tree grow here? Forests cluster where it is moist and the forest layer is high. */
  hasTree(tx, ty, tileType) {
    if (tileType !== TILE.GRASS || this.noGrowth(tx, ty)) return false;
    const T = TERRAIN;
    const biome = this.layers.biomes.at(tx, ty);
    const flora = Flora.get(biome);
    const raw = (T.treeBase + 0.9 * Math.max(0, this.forestiness(tx, ty) * 0.9 + this.moisture(tx, ty) * 0.5 - 0.02) + TreeBoost[biome]) * (flora && flora.treeScale !== undefined ? flora.treeScale : 1);   // (the old, even density; the biome's plant list can thin or thicken its trees: `treeScale`)
    const x = (this.groveNoise.fractal(tx / T.groveScale, ty / T.groveScale, 2) + raw * T.groveWet - T.groveLo) / (T.groveHi - T.groveLo), gate = x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);   // 0 between groves, 1 in the middle of one
    const density = GameSettings.treeDensity(biome, raw * T.loneFactor + gate * Math.min(raw * T.groveBoost, T.groveMax), T.treeMax);   // (the Admin page's amount and cap per biome)
    return hash3(this.seed, tx, ty, 1) < density;
  }

  /** Which biome a tile belongs to: decides which berries grow there, which ponies live there and what colour the ground is. Beaches and clay flats are
   *  decided by the tile; everything else by the BIOME LAYER (rarity-weighted regions across the whole map). */
  biomeAt(tx, ty, tileType) {
    if (tileType === TILE.CLAY) return 'clay';
    if (tileType === TILE.SAND) return 'beach';
    return this.layers.biomes.at(tx, ty);
  }

  /** A bush on this tile? Returns { biome, berry } or null. The hash check is first so most tiles exit immediately. */
  bushAt(tx, ty, tileType) {
    if (tileType === TILE.STONE || isWaterTile(tileType) || tileType === TILE.CLAY || tileType >= TILE.CAVE) return null;
    const h = hash3(this.seed, tx, ty, 11);
    if (h >= MAX_BUSH_CHANCE || this.noGrowth(tx, ty)) return null;
    const biome = this.biomeAt(tx, ty, tileType);
    if (h >= BushChance[biome]) return null;
    const table = Flora.bushesIn(biome) || BiomeBerries[biome], total = table.reduce((n, [, w]) => n + w, 0);       // (the biome's plant list: js/data/flora/)
    let roll = hash3(this.seed, tx, ty, 12) * total;
    for (const [berry, weight] of table) { if ((roll -= weight) < 0) return { biome, berry }; }
    return { biome, berry: table[0][0] };
  }

  /** The species of the tree that grows on this tile, from its biome's plant list (js/data/flora/), or null for a biome without one (the older apple / oak / pine rules decide). */
  treeSpeciesAt(tx, ty) {
    const list = Flora.treesIn(this.layers.biomes.at(tx, ty));
    return list ? Flora.pick(list, hash3(this.seed, tx, ty, 97)) : null;
  }
  /** A patch of mushrooms on this tile? Returns the mushroom's item id or null. Only biomes whose plant list has mushrooms grow them. */
  mushroomAt(tx, ty, tileType) {
    if (tileType !== TILE.GRASS && tileType !== TILE.DIRT) return null;
    const h = hash3(this.seed, tx, ty, 98);
    if (h >= MAX_MUSHROOM_CHANCE || this.noGrowth(tx, ty)) return null;
    const flora = Flora.get(this.layers.biomes.at(tx, ty));
    return flora && flora.mushrooms && h < flora.mushroomChance ? Flora.pick(flora.mushrooms, hash3(this.seed, tx, ty, 99)) : null;
  }

  /** A loose stone on this tile? Rocky ground is full of them. Returns true / false. */
  stoneAt(tx, ty, tileType) {
    if (isWaterTile(tileType) || tileType >= TILE.CAVE) return false;
    const h = hash3(this.seed, tx, ty, 16);
    if (h >= MAX_STONE_CHANCE || this.noGrowth(tx, ty)) return false;
    return h < (tileType === TILE.STONE ? ROCKY_STONE_CHANCE : StoneChance[this.biomeAt(tx, ty, tileType)]);
  }

  /** A flax plant (harvest for string) on this tile? */
  flaxAt(tx, ty, tileType) {
    if (tileType !== TILE.GRASS && tileType !== TILE.DIRT) return false;
    const h = hash3(this.seed, tx, ty, 42);
    if (h >= MAX_FLAX_CHANCE || this.noGrowth(tx, ty)) return false;
    return h < FlaxChance[this.biomeAt(tx, ty, tileType)];
  }

  /** Does this tree bear apples? */
  appleTreeAt(tx, ty) { const h = hash3(this.seed, tx, ty, 60); return h < 0.7 && h < AppleTreeChance[this.biomeAt(tx, ty, TILE.GRASS)]; }
  /** Which apple an apple tree here bears: if its biome has `edgeApples` and one of those neighbours is within EDGE_APPLE_RANGE tiles, a
   *  roll against that apple's chance (now and then an Orchard tree beside a Crystal Hollow bears crystal apples); else its biome's `apples`
   *  table. One kind per tree, always the same. */
  appleKindAt(tx, ty) {
    const own = this.biomeAt(tx, ty, TILE.GRASS), edges = BiomeEdgeApples[own];
    if (edges) {
      const h = hash3(this.seed, tx, ty, 64), rare = Object.values(edges).reduce((m, [, chance]) => Math.max(m, chance), 0);
      if (h < rare) for (let d = 2; d <= EDGE_APPLE_RANGE; d += 2) for (let k = 0; k < 8; k++) {             // (the roll first: most trees never look)
        const b = this.layers.biomes.at(Math.round(tx + Math.cos(k * Math.PI / 4) * d), Math.round(ty + Math.sin(k * Math.PI / 4) * d));
        if (edges[b] && h < edges[b][1]) return edges[b][0];
      }
    }
    const table = BiomeApples[this.biomeAt(tx, ty, TILE.GRASS)] || [['apple', 1]], total = table.reduce((n, [, w]) => n + w, 0);
    let roll = hash3(this.seed, tx, ty, 63) * total;
    for (const [item, weight] of table) { if ((roll -= weight) < 0) return item; }
    return table[0][0];
  }
  /** A mound of sand hiding a bottle (sand only), and a bottle floating in the shallows. */
  moundAt(tx, ty, tileType) { return tileType === TILE.SAND && hash3(this.seed, tx, ty, 61) < BURIED_BOTTLE_CHANCE && !this.noGrowth(tx, ty); }
  floatingBottleAt(tx, ty, tileType) { return tileType === TILE.SHALLOW && hash3(this.seed, tx, ty, 62) < FLOATING_BOTTLE_CHANCE; }

  /** An item lying on this tile (from ItemSpawnTable: each item's rate per 1000 open tiles of its biome), or null. */
  lootAt(tx, ty, tileType) {
    if (isWaterTile(tileType) || this.noGrowth(tx, ty)) return null;
    const h = hash3(this.seed, tx, ty, 70);
    if (h >= MAX_LOOT_CHANCE) return null;
    const table = ItemSpawnTable[this.biomeAt(tx, ty, tileType)];
    if (!table) return null;
    let roll = h * 1000;
    for (const [item, rate] of table) if ((roll -= rate) < 0) return item;
    return null;
  }

  /** A diggable clay deposit on this tile? */
  clayAt(tx, ty, tileType) { return tileType === TILE.CLAY && hash3(this.seed, tx, ty, 24) < CLAY_DEPOSIT_CHANCE; }

  /** The animal home in this chunk, or null: { node: { type, tx, ty, x, y, count, biome, variant }, members: [{ type, x, y, gene, variant, level, biome }] }.
   *  Deterministic, so a chunk always holds the same home. WHAT lives here is decided by the ZONE (each creature's own data says which ring it belongs to and
   *  how common it is). Wild ponies have no home: they come and go with the mornings (wildPonies.js), so a pony roll gives no group here.
   *  `free(tx, ty)` (optional) says whether a tile may hold the home's marker (no tree or bush on it). */
  animalGroup(cx, cy, tileOf, free) {
    if (hash3(this.seed, cx, cy, 21) >= FAUNA_CHANCE) return null;
    for (let attempt = 0; attempt < 10; attempt++) {
      const tx = cx * CHUNK_SIZE + Math.floor(hash3(this.seed, cx, cy, 30 + attempt) * CHUNK_SIZE);
      const ty = cy * CHUNK_SIZE + Math.floor(hash3(this.seed, cx, cy, 50 + attempt) * CHUNK_SIZE);
      const tile = tileOf(tx, ty);
      if ((tile !== TILE.GRASS && tile !== TILE.DIRT) || Village.influence(tx, ty) >= 1 || this.apple.blocks(tx, ty) || this.kingdoms.blocks(tx, ty) || this.highways.has(tx, ty) || this.isGate(tx, ty) || (free && !free(tx, ty))) continue;   // not in the village, not on rock / water, not in a gateway
      const biome = this.biomeAt(tx, ty, tile), fauna = Fauna.poolAt(this.layers.zones.faunaAt(tx + 0.5, ty + 0.5), biome);
      if (!fauna.length) continue;
      const total = fauna.reduce((n, f) => n + f.weight, 0);
      let roll = hash3(this.seed, cx, cy, 22) * total, chosen = fauna[0];
      for (const f of fauna) { if ((roll -= f.weight) < 0) { chosen = f; break; } }
      if (chosen.pony) return null;
      const type = chosen.id, [min, max] = chosen.group, count = min + Math.floor(hash3(this.seed, cx, cy, 23) * (max - min + 1));
      const node = { type, tx, ty, x: tx + 0.5, y: ty + 0.5, count, biome, variant: Math.floor(hash3(this.seed, cx, cy, 24) * 4) };
      const members = Array.from({ length: count }, (_, i) => {
        const x = node.x + (hash3(this.seed, cx, cy, 60 + i) - 0.5) * 2.4, y = node.y + (hash3(this.seed, cx, cy, 80 + i) - 0.5) * 2.4;
        return { type, x, y, gene: Math.floor(hash3(this.seed, cx, cy, 100 + i) * 2147483647), variant: 0, level: AnimalLevels.roll(type, x, y, hash3(this.seed, cx, cy, 120 + i), this.layers), biome };
      });
      return { node, members };
    }
    return null;
  }

  /** A shoreline water tile in this chunk where a boat can sit (or null). `tileOf` reads the chunk's own tiles first. */
  boatSpot(cx, cy, tileOf) {
    if (!Village.hasBoatFeature(cx, cy) && hash3(this.seed, cx, cy, 8) >= 0.25) return null;
    const spots = [];
    for (let ly = 0; ly < CHUNK_SIZE; ly++) for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const tx = cx * CHUNK_SIZE + lx, ty = cy * CHUNK_SIZE + ly;
      if (!isWaterTile(tileOf(tx, ty))) continue;                      // boats sit in the shallows, at the water's edge
      let water = 0, shore = 0, openX = 0, openY = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        if (isWaterTile(tileOf(tx + dx, ty + dy))) { water++; openX += dx; openY += dy; }
        else if (!dx || !dy) shore++;
      }
      if (water >= 5 && shore >= 1) spots.push({ x: tx + 0.5, y: ty + 0.5, facing: Math.atan2(openY, openX) });
    }
    return spots.length ? spots[Math.floor(hash3(this.seed, cx, cy, 9) * spots.length)] : null;
  }
}
