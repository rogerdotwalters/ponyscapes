'use strict';
/* LAYER STACK - the world is generated in layers, each its own class. The terrain generator composes them and asks each one only its own
 * question: zones ("which zone, where are the walls and gates, how strong?"), biomes ("what kind of land?"), dungeons ("where is the way in?").
 * `rings` is the zone layer under its old name (see layers/zoneLayer.js). The earlier ring/biome-cell world is kept in legacy/ring-world/. */
class WorldLayers {
  constructor(terrain, seed) {
    this.zones = new ZoneLayer(seed);
    this.rings = this.zones;
    this.biomes = new BiomeLayer(this.zones);
    this.zones.biomes = this.biomes;
    this.dungeons = new DungeonLayer(terrain, this.zones);
    this.apple = new AppleKingdomLayer(this.zones);                    // the Apple Kingdom's plot in the Orchard (layers/appleKingdom.js)
    this.kingdoms = new KingdomsLayer(this.zones);                     // a kingdom in every other land (layers/kingdoms.js)
    this.highways = new HighwayLayer(terrain, this.zones, this.apple, this.kingdoms);   // the stone roads that join every town (layers/highways.js)
  }
}
