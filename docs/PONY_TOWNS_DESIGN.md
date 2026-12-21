# Pony Towns: design and implementation plan

A brainstorm and step-by-step build plan for five connected features:

1. **Every villager is a pony.**
2. **More characters from the show**: Starlight Glimmer, Zecora, Trixie, the Apple family, the Crusaders and others.
3. **Towns, homes and housing**: ponies live in homes, homes belong to towns, and new towns can be founded.
4. **Jobs and tasks**: ponies gather wood and food, haul, build, farm and craft by themselves.
5. **The Apple Kingdom town**: a hand-built farm town in the Orchard, with a barn, a cider mill, orchard rows and a silo.

The player is the **town planner**. Ponies are the **workers**. The player decides what gets built, who lives where and who does which job. The ponies do the walking, chopping and carrying.

> Like `data/ponies/legends.js`, the named characters here are a fan tribute. Keep them out of anything sold or published as official.

---

## 0. What the code does today (the parts this plan builds on)

| Area | Where | What it gives us |
|---|---|---|
| Villagers | `shared/npcSystem.js`, `shared/npc.js`, `data/npcs/*.js` | A daily routine (home 21:00-6:30, shop 8-17, wander the rest of the day). Routes are A* paths worked out once when the world is made. **Villagers nobody is near do not walk: they jump to where the clock says they should be.** Reuse this trick for workers. |
| Pony villagers | `data/npcs/celestia.js`, `luna.js` (`pony: 'celestia'`), `renderer.js::_drawPonyVillager` | Villagers can already be drawn as ponies. The renderer looks up the variety by id and builds a fixed look with `PonyLook.fromGene(9100, idx, 'legendary')`. |
| Named ponies | `data/ponies/legends.js`, helper `L(...)` | One line registers a fixed variety, a kind, a power, a skill tree, a collector coin and a Pony Book card. |
| Your ponies | `shared/animalSystem.js` (`ponyFollows`, `_thinkTamed`), `serverOwned.js::_ponyCmd` | Owned ponies already have the states **follow**, **stay**, **stall** and **roam**. A job becomes one more state. |
| Commands | `client/clientGame.js` (`ponyCmd`) → `gameServer.js` switch (`case 'ponyCmd'`) → `serverOwned.js` | New town commands use the same path. |
| Buildings in the village | `shared/layers/buildingSites.js` (`PLACED`), `data/buildings/*.js` | Fixed sites with doors and rooms. Room grids are named by list index, so **new entries only go at the end**. `ruinedAs` plus `BuildingVersions` already handles "ruined until restored". |
| Player-placed buildings | `shared/buildSystem.js` (`StructureDefs`: barn 5x4, stable 3x2, stockpiles) | Placeable buildings with a footprint (`size`, `door`, `*_part` tiles). Walls and floors are turned off (`CONFIG.sim.construction`), but **station-style buildings still work**. Use this pattern for pony homes. |
| Storage and upgrades | `shared/stockpiles.js` (`Stockpiles`, `BuildingUpgrades`, `TOWN_RANGE = 24`), `client/ui/townUI.js` | Shared resource storage, plus "upgrade a building with materials from nearby stockpiles". The Town window (T) becomes the town management screen. |
| Resources | `treeSystem.js` (`damage`, `rollLogCount`), `forageSystem.js` (`pick`, `cut`), `farming.js` (till, water, harvest) | The server actions a worker pony needs. Workers call these the same way a player's tool does. |
| Time | `time.js` (`DayCycle.hourAt`), `seasons.js` | Work shifts, daily wages and a "morning report". |
| Saves | `shared/saveData.js` (sanitised world save) | New `towns` block. Every field gets clamped the way `stockpiles` is. |
| Snapshots | `deltaCodec.js` (`ChangeGate`), `snapshotBuilder.js` | Send town state only when its revision number changes, like `collectTreeStates`. |
| Zones | `layers/zoneLayer.js` (`centreOf(index)`), `data/zones/orchard.js` (biome `apple`) | Zone positions come from the world seed. **A town outside the Meadows cannot use the fixed `PLACED` list.** See section 5. |
| Bots | `shared/botSystem.js` | A small player-like AI. Useful as a reference, but workers should be cheaper than bots. |

**Name clash to avoid:** animals already use `a.home` as a *position* (where a pet potters about). Put every new town field under **`a.town = { id, house, work, task }`**. Do not reuse `home`.

---

## 1. Every villager is a pony

### Goal
Bramble, Hilda, Hazel, Tobias, Marin, Captain Rowan, Ozzy, Dr. Fern, Elder Wren, Pip, Hattie and Marnie all become ponies. They keep their names, jobs, routines, tastes and dialogue. Each one gets a coat, mane, kind (earth pony, pegasus or unicorn) and a cutie mark that fits their job.

### Steps
1. **New file `data/ponies/villagers.js`**, loaded after `legends.js`. It holds a helper `V(id, name, kindName, flags, coat, mane, mark, accessory)` that registers:
   * a `PonyVariantTable` entry with `villager: true, legend: false, biome: null` (never wild, never bred, **no coin and no Pony Book card**)
   * a `PonyKinds` entry `pony_v_<id>`, `rarity: 'common'`, with no power.

   Append these to the **end** of the variety table, like legends, so saved ponies keep their variety numbers.
2. **Point each NPC at its look:** in each `data/npcs/*.js` add `pony: 'v_baker'` and so on, and drop `look` and `gear`. In `data/npcs/registry.js` remove `look` from `required` (require `look` **or** `pony`).
3. **Renderer:** `_drawPonyVillager` hard-codes `'legendary'` and gene 9100. Read the rarity from the variety instead (`v.legend ? 'legendary' : 'common'`), so plain villagers don't get the legendary glow. The Pixi renderer records the canvas renderer (`pixi/canvasRecorder.js`), so it should follow without changes. Check it with `?renderer=pixi`.
4. **Make `look` optional in the villager constructor:** `shared/npc.js` calls `def.look.slice()`, which crashes when `look` is missing. Change it to `(def.look || [0,0,0,0,0,0]).slice()`, or skip it when `def.pony` is set. Then run `grep -rn "\.look\|\.gear" client/render/renderer.js` to find the person-drawing path, and make sure every villager with `pony` goes through `_drawPonyVillager`. If you want a pony portrait in the dialogue window, `pixelPony.js` can draw the head.
5. **Accessories in place of clothes:** the old `gear` (capes, garb) becomes pony accessories: Rowan wears a guard helmet, Ozzy a saddlebag, Elder Wren a shawl. Use the existing `accessory` field or add small overlays to `pixelPony.js`.
6. **Test:** `tools/test-villagers.js` checks that every NPC has `pony`, that each one resolves to a variety, that no villager variety shows up in wild spawns (`wildPonies.js`) or breeding, and that old saves still load.

### Suggested looks

| NPC | Kind | Coat / mane | Cutie mark |
|---|---|---|---|
| Bramble (baker) | Earth | wheat / cocoa | three loaves |
| Hilda (smith) | Earth | slate / ember red | anvil |
| Hazel (carpenter) | Earth | tan / hazel | saw and plank |
| Tobias (farmer) | Earth | straw / brown | wheat sheaf |
| Marin (fisher) | Pegasus | sea grey / teal | fish and hook |
| Captain Rowan (guard) | Pegasus | steel / navy | shield |
| Ozzy (merchant) | Unicorn | gold / plum | coin bag |
| Dr. Fern (vet) | Unicorn | mint white / green | heart and cross |
| Elder Wren | Unicorn | grey / white | hourglass |
| Pip (child) | Earth foal, **blank flank** | peach / orange | none yet (see "cutie mark quests", section 7) |
| Hattie (innkeeper) | Earth | rose / cream | mug |
| Marnie (shepherd) | Earth | cream / lilac | crook and wool |

---

## 2. More show characters

Each character needs **two registrations**:
* a **look** (a `L(...)` line in `legends.js`, so they get a power, coin and card), and
* a **villager entry** (`data/npcs/<id>.js` with `pony: '<id>'`, a home, a role, tastes and dialogue).

Most of them also get a **job specialty** and a **home town** (sections 4 and 5).

### Characters to add first

| Character | Kind | Home town | Role / specialty | Power idea |
|---|---|---|---|---|
| **Starlight Glimmer** | Unicorn | Meadows village (Friendship School) | Teacher: makes ponies nearby learn jobs faster | *Equal Sign*: removes buffs from enemies and slows them |
| **Zecora** | **Zebra** (new kind) | A hut at the Forest's edge | Potion maker: turns herbs and mushrooms into tonics. Speaks in rhyme. | *Brewing Cauldron*: heal-over-time cloud |
| **Trixie** | Unicorn | Travels between towns in a wagon | Travelling merchant who sells rare items. She shows up in a different town each week. | *Great and Powerful*: firework scare + smoke |
| **Applejack** (already a legend) | Earth | Apple Kingdom | Farm boss: apple harvest +50% | already registered |
| **Big McIntosh** | Earth | Apple Kingdom | Hauler: carries twice as much, pulls carts | *Eeyup*: a heavy buck that knocks enemies back |
| **Granny Smith** | Earth (elder) | Apple Kingdom | Cook: apples → pies and cider. Tells stories. | none (a villager only) |
| **Apple Bloom, Sweetie Belle, Scootaloo** | Earth / Unicorn / Pegasus foals, **blank flanks** | Apple Kingdom clubhouse | Each hands out a "cutie mark quest" chain (section 7) | none (villagers only) |
| **Princess Cadance** | Alicorn | Crystal Hollow (later) | Raises town happiness by +1 tier | *Love Shield* |
| **Shining Armor** | Unicorn | Crystal Hollow | Guard captain: town defence | *Barrier Bubble* |
| **Maud Pie** | Earth | Stone quarry (Meadows hills) | Miner: stone and gems | *Rock Farm*: stone shards |
| **Derpy** | Pegasus | Meadows village | Mail pony: delivers between towns (a hauler between settlements). Loves muffins. | none |
| **Cheerilee** | Earth | Meadows village | Schoolteacher: foals learn faster | none |
| **Sunburst** | Unicorn | Crystal Hollow | Scholar: unlocks blueprints | *Bright Burst* |
| **Spitfire** | Pegasus | Rainbow Skies | Weather team: rain on your fields | *Wonderbolt Dive* |

**Zecora needs a new kind.** Add `PonyKinds` `pony_zebra` and a **stripe pattern** to `pixelPony.js` (a second coat colour drawn as bands across the body and in the mane). Once the pattern exists, the breeding system can use it as a `pattern` gene later.

**Non-ponies** (Spike, Discord) would need new creature sprites. Leave them for a later pass.

**How to meet them:** characters are **villagers first**, not something you catch. At **13+ hearts** (the top friendship band in `data/friendship/levels.js`) a character can **join one of your towns**. They then show up in the job screen with their specialty bonus, but you can't ride or breed them. Legendary ponies called from Dev settings stay separate, as they are now.

---

## 3. Towns and homes

### 3.1 Data model (server side, saved with the world)

```js
map.towns = {
  meadows: {                          // the starting village is town #1
    id: 'meadows', name: 'Ponyville Meadows', founder: null,
    center: { x: 20, y: 20 }, radius: 40, zone: 0,
    tier: 1,                          // Camp → Hamlet → Village → Town → Kingdom (unlocks what you can build)
    happiness: 60,                    // 0-100: changes how fast ponies work and how often they have foals
    houses:  { <houseId>: { type: 'pony_cottage', tx, ty, beds: 2, residents: [ponyId, ...] } },
    works:   { <workId>:  { type: 'lumber_camp',  tx, ty, slots: 2, workers: [ponyId, ...], queue: [] } },
    orders:  [ /* standing orders, see 4.3 */ ],
    ledger:  { day: 41, made: { log: 34, apple: 120 }, eaten: { apple: 18 } }   // the morning report
  },
  apple_kingdom: { ... }
};
```

On each pony that lives in a town:

```js
a.town = { id: 'meadows', house: 'h3', work: 'w1', task: null, xp: { wood: 120, food: 40 }, mood: 72 };
```

**Rules**
* A pony belongs to **at most one town**. It needs a bed to be happy. A pony without a bed **camps**: it works at 70% speed and loses mood.
* **Your own ponies** (caught or bred) and **befriended characters** can both live in towns. Your *main pony* and any pony you're riding or leading can't be assigned until you leave them.
* An assigned pony **stops following you**. Tap it to get the new buttons **Work**, **Visit me** (comes to you for the day) and **Release from town**.

### 3.2 Homes and work buildings (placeable)

Add these to `StructureDefs`, built like `barn` and `stable` (`size`, `door`, and a `*_part` entry for the other tiles):

| Building | Size | Beds / slots | Unlocks at | Cost (a starting point) |
|---|---|---|---|---|
| **Pony Cottage** | 3x3 | 2 beds | Camp | 40 plank, 10 stone |
| **Family House** | 4x3 | 4 beds | Hamlet | 80 plank, 30 stone, 10 brick |
| **Bunkhouse** | 5x3 | 6 beds (−mood) | Hamlet | 60 plank, 10 rope |
| **Lumber Camp** | 3x2 | 2 workers: chop trees | Camp | 30 plank, 1 axe |
| **Forager's Hut** | 3x2 | 2 workers: berries, mushrooms, apples | Camp | 30 plank, 5 string |
| **Farmhouse + fields** | 4x3 | 3 workers: till, plant, water, harvest | Hamlet | 60 plank, 1 hoe |
| **Granary** | 3x3 | stores food; ponies eat from here | Camp | 40 plank, 20 stone |
| **Sawmill** | 4x3 | 2 workers: log → plank | Hamlet | 60 plank, 20 stone |
| **Bakery / Kitchen** | 3x3 | 1 worker: apples, berries, eggs → pies, bread | Village | 50 plank, 30 brick |
| **Workshop** | 4x3 | 2 workers: craft any `recipeDefs` recipe from the stockpiles | Village | 80 plank, 20 brick |
| **Friendship Banner** | 1x1 | **founds a town** (section 6) | always | 20 plank, 5 wool, 1 golden apple |

**Building is a project, not instant.** Placing one drops a **blueprint** (a ghost footprint) with a materials list. Players or **builder ponies** deliver materials to it, then builder ponies spend work-hours raising it. While it goes up, draw scaffolding with `structureSprites.js`. Placing a finished building straight away stays as a Dev setting.

**Interiors:** start by having cottages use the existing `cottage` interior (`content/interiors.js`), with beds as furniture. A pony "sleeps" by going inside, the same way `NpcSystem._settle(n, 'home')` already works.

### 3.3 Town tiers

| Tier | Needs | Unlocks |
|---|---|---|
| Camp | a Friendship Banner | Cottage, Lumber Camp, Forager's Hut, Granary, stockpiles |
| Hamlet | 4 residents, 200 wood delivered | Family House, Bunkhouse, Farmhouse, Sawmill |
| Village | 10 residents, happiness ≥ 50, a Bakery | Workshop, Well, Market stall (trade between towns) |
| Town | 20 residents, 3 kinds of work done | Town Hall (more standing orders), Festival grounds |
| Kingdom | 40 residents, a princess resident | A castle restoration, the kingdom festival |

---

## 4. Jobs and tasks

### 4.1 Job types

| Job | What the pony does | Server call it reuses | Output goes to |
|---|---|---|---|
| **Woodcutter** | walks to a living tree inside the work radius and chops it, then carries the logs back | `TreeSystem.damage`, `rollLogCount` | wood stockpile |
| **Forager** | picks berry bushes, mushrooms and fallen apples | `ForageSystem.pick` | granary |
| **Apple picker** | bucks apple trees (fruit falls, the tree is unharmed) | new `TreeSystem.shake` | granary |
| **Farmer** | tills, plants seeds from the granary, waters, harvests | `Farming._till`, `_water`, `_harvestPlot` | granary |
| **Hauler** | moves goods: blueprint deliveries, stockpile to workshop, town to town | `Stockpiles.deposit` / take | wherever the order says |
| **Builder** | works on the nearest blueprint that has all its materials | new `TownSystem.build` | the building |
| **Crafter** | runs the building's recipe queue | `CraftingSystem` with stockpiles as the source | stockpile |
| **Cook** | food → meals (meals raise mood far more than raw food) | recipes | granary |
| **Caretaker** | feeds and grooms stabled ponies, refills water | `Stable` feeding | ponies |

### 4.2 The worker brain (`shared/workSystem.js`, new)

A small state machine for each working pony, run from `AnimalSystem._thinkTamed` when `a.town && a.town.work` is set (check this before follow/stay):

```
 REST (night, in bed) ─06:30─▶ COMMUTE ─▶ PICK TASK ─▶ GO TO TARGET ─▶ WORK (timer) ─▶ CARRY ─▶ DEPOSIT ─┐
        ▲                                     ▲                                                          │
        └──────────── 21:00 go home ──────────┴───── bag not full and the shift goes on ◀───────────────┘
 Midday: EAT (walk to the granary and eat 1 food; no food means −mood)
```

* **Picking a target:** look for the nearest valid target inside the work radius (`works.radius`, 12-20 tiles). **Reserve** it (`map.reserved[tileKey] = ponyId`) so two ponies never chop the same tree.
* **Moving:** use `findPath` the way villagers do, plus the steering the animal system already has (`_steerTo`). A pony that gets stuck is helped to the next point, the same as `NpcSystem._follow` does.
* **Carrying:** pegasi carry 4, earth ponies 6, Big McIntosh 12. While a pony carries something, draw it on its back (a log bundle, an apple basket) in `pixelPony.js` as `a.carry = 'log'`.
* **Talking:** every so often a worker says a short line (`"Timber!"`, `"These apples are ready!"`, `"I'm tuckered out..."`) through the speech bubble villagers already use.

**Ponies nobody can see (performance).** Work like `NpcSystem`: if no player is within `NPC_ACTIVE_RADIUS`, don't walk the pony. Once per game hour, **settle the work in bulk**:

```
yield = rate[job] × skill(pony, job) × moodFactor × hours
```

Apply real effects so the world stays honest: fell that many real trees from the reserved list, take that many real forage nodes, add the results to the stockpile. Hundreds of workers then cost almost nothing, which follows the "idle ponies do no physics" rule in the README.

### 4.3 Tasks and standing orders (what the player controls)

Three levels of control, simplest first:

1. **Job assignment:** "Bluebell works at the Lumber Camp." She does whatever that building does, forever.
2. **One-off tasks:** "Gather 50 wood", "Bring 30 apples to the Apple Kingdom", "Build the Family House". These go into a town's **task board** with a priority (Low / Normal / Urgent). Free ponies (hauler, builder or *Any job*) take the top task they're able to do.
3. **Standing orders:** "Keep the wood stockpile above 150", "Keep 40 food in the granary", "Make planks while there are over 100 logs". The town adds tasks by itself when an order isn't met. This is what makes towns run themselves.

```js
order = { id, kind: 'keepAbove', item: 'log', count: 150, priority: 1, enabled: true }
task  = { id, kind: 'gather' | 'haul' | 'build' | 'craft', item, count, done, from, to, priority, takenBy: [ponyIds] }
```

### 4.4 Pony skills for jobs

* **Kind:** earth ponies +25% farming, hauling and building. Pegasi +25% foraging and apple picking, and they move faster. Unicorns +25% crafting and cooking, and they can carry by magic (no slow-down while carrying).
* **Cutie mark:** a mark that matches the job gives **+50%**. The existing marks map cleanly: apple → apple picking, flower → farming, drop → caretaker, star or moon → crafting, note → cook (the song makes the food better), heart → caretaker, cloud → hauler (pegasus).
* **Job XP:** `a.town.xp[job]` goes up while the pony works. The level shows in the Pony Book as stars (★☆☆☆☆) and adds +5% per star.
* **Pony level and genes:** a pony's quality score (`ponyQuality.js`) adds a small speed bonus. This finally gives breeding a farm-side reason.

### 4.5 Food and mood

* Each working pony eats **1 food a day** from its town's granary. Better food (pie, cider) gives more mood.
* **Mood** (0-100) comes from: a bed (+20), a meal (+10 to +25), friends living nearby, the town's decorations (flowers, lanterns and hedges count), being overworked (−), and having no job (−5: ponies like having something to do).
* **The town's happiness** is the average mood. It changes work speed (×0.7 to ×1.3) and how often new **settler ponies** wander in. When happiness is above 70 and there are free beds, a wild pony of the local variety may arrive and ask to join. This gives the player a new way to get ponies that isn't catching them.

---

## 5. The Apple Kingdom town

### 5.1 Where it goes
The Orchard (zone `orchard`, biome `apple`) is placed from the world seed, so its position isn't known when the code loads. Add a new layer:

* **`shared/layers/townSites.js`**, set up once the zone layout exists: `TownSites.init(zoneLayer)`. It takes the town's plan (written in coordinates relative to the zone's centre), places it at `zoneLayer.centreOf(orchardIndex)`, and keeps the whole layout a **pure function of tile coordinates**, the same way `Village.pavedAt` and `BuildingSites.at` are. Chunks can then ask "what's here?" on their own.
* **Room grids:** name them `'town:apple_kingdom:<i>'` so they never clash with `room:<index>` from `BuildingSites`. Register the new grid prefix in `shared/grids.js`.
* **Ground:** dirt farm roads (not stone paving), fenced paddocks, and **rows of apple trees** planted on a grid, instead of the random trees `floraSystem` grows. Keep the flora system from planting saplings inside the town's area.
* Check it in `map-preview.html` against several seeds. The town must never land across a cliff or a gateway. If it doesn't fit, move it toward the zone's centre until it does.

### 5.2 The plan

```
                 ┌───────── orchard rows (apple trees on a grid, many kinds) ─────────┐
                 │  🍎 🍏 🍎 🍏 🍎 🍏    🍎 🍏 🍎 🍏 🍎 🍏    🍎 🍏 🍎 🍏 🍎 🍏      │
                 └──────────────────────────┬────────────────────────────────────────┘
   [ Clubhouse ]                            │ dirt road
   (in a tree)        [ BIG RED BARN ]   [Silo]     [ Cider Mill ]  ── cider press minigame
                      (stable, 8 stalls)                            
        [ Farmhouse ]──── yard ────[ Well ]──── [ Apple Stand ] (shop: buy/sell apples)
        (Applejack, Granny,                       
         Big Mac, Apple Bloom)      [ Pumpkin & carrot fields ]   [ Cottage ][ Cottage ][ Cottage ]
                                                                    (empty homes for your ponies)
   ─── gate from the Meadows ────────────────────────────────────────────────────────────
```

| Building | What it's for |
|---|---|
| **Big Red Barn** | A second stable (12 stalls), plus apple storage (counts as a granary) |
| **Farmhouse** | Home of the Apple family; Granny Smith's kitchen sells pies |
| **Silo** | A big food store (granary level 3) |
| **Cider Mill** | A workshop: 10 apples → 1 cider. Sells cider in autumn. Possible cider-press minigame. |
| **Apple Stand** | A shop that buys apples at a good price and sells the rare apple kinds |
| **Clubhouse** | The Cutie Mark Crusaders' tree house: cutie mark quests (section 7) |
| **Cottages ×3** | Empty homes: the first places you can house your own ponies |
| **Well, fields, paddock** | Farming, and a place for working ponies to graze |

### 5.3 How it plays
* **It starts run-down.** Use `ruinedAs` and `BuildingVersions`: a broken barn, an empty silo, a boarded-up mill. Applejack's first quest, *"Applebuck Season"*, asks you to bring 3 ponies to help with the harvest. Assigning them restores the barn and opens the town's job screen.
* **Restoring each building** is a quest that needs materials delivered (the stockpile upgrade code already does this).
* **The apple harvest** peaks in autumn (`seasons.js`). Apple trees in town give 3x fruit then, and the **Apple Harvest Festival** happens on the last day of autumn if the silo is full: music, stalls, and a rare golden apple sapling as the reward.
* **Supply lines:** the Apple Kingdom makes a lot of food and little wood. The Meadows is the other way round. This gives **haulers and Derpy's mail route** a real reason to exist, and makes it worth running more than one town.

### 5.4 Apple Kingdom residents
Applejack (the farm boss), Big McIntosh (hauler), Granny Smith (cook), Apple Bloom (quests), plus 4-6 **generic apple family ponies** (`V(...)` villagers with randomly generated earth-pony looks and apple marks, such as "Golden Delicious" or "Red Gala"). These start as town workers, so the town runs a little before you arrive.

---

## 6. Founding new towns

1. Craft a **Friendship Banner** and place it at least 60 tiles from any other town's centre.
2. Name the town (a text prompt; sanitise it the way room codes are).
3. A ring of **radius 24** (`TOWN_RANGE` already exists) becomes the town's area. Stockpiles and buildings inside it belong to that town.
4. **Moving ponies:** in the town screen, pick ponies and press *Move to <town>*. They walk there (or arrive at once if nobody is watching) and camp until they have beds.
5. Each town has its own stockpiles, task board and standing orders. **Trade routes** (from Village tier): "Every morning, a hauler takes 20 apples from the Apple Kingdom to the Meadows."

Ponies building on their own: when a town has more residents than beds, enough wood in its stockpiles and a free builder, **the town places a cottage blueprint by itself** on a free plot (pick the plot from a simple grid pattern round the banner, avoiding paths and fields). The player can turn this off for each town. This is the "ponies create things themselves" part: towns grow without being told to.

---

## 7. Extra ideas that suit the show

* **Cutie mark quests.** Foals and *blank-flank* ponies (born without a mark, or given one by a gene) **earn their cutie mark by working**. After about 10 game-hours at a job, there's a chance each hour that the mark appears: a sparkle effect, a toast ("Pip got her cutie mark! A loaf of bread!") and a permanent +50% bonus at that job. The Crusaders' clubhouse gives you quests to find the marks of specific ponies.
* **Friendship lessons.** Ponies who work together build up "friendship" with each other. Pairs of good friends get +10% when they work at the same building. Starlight Glimmer's school speeds this up.
* **Mood bubbles.** Use the existing want-bubble art (`client/render/wantBubble.js`) to show what a pony needs: a bed icon, an apple icon, or a heart when they're happy.
* **Morning report.** When you wake up (`sleepSystem.js`), a scroll shows what each town made yesterday, what ran low, and who got a cutie mark.
* **Night events.** ✅ First one done as **bat raids** (`shared/raidSystem.js`): Vampire Fruit Bats raid a town's Granary and orchard at night, and ponies (above all the new Guard job) fight them off. Was: Timberwolves (a `nightEvents.js` hook) try to raid a granary that has no guard. A guard job (Shining Armor's specialty) keeps them away.
* **Weather team.** Pegasi with a cloud mark can be given the job *Weather*: they bring rain to their town's fields (`weather.js` already waters fields when it rains).
* **Trixie's wagon.** Each week she sets up in a random town and sells rare seeds, a blueprint or a hybrid foal.

---

## 8. Screens and controls

### 8.1 Town window (T): becomes the **Town Ledger**
Tabs (reuse `panelGroup.js`):

* **Overview:** the town picker, its tier and progress to the next tier, happiness, beds used out of total, and yesterday's report.
* **Ponies:** a roster table: portrait, name, kind, mark, job, home and mood. Each row has drop-downs for **Job** and **Home**, and a **Move to town** button. You can filter by idle, homeless or unhappy. Selecting several and assigning them all at once matters once a player has hundreds of ponies.
* **Buildings:** each work building with its worker slots. Drag a pony into a slot, or tap the slot and pick from a list. Crafting buildings also show their recipe queue.
* **Tasks:** the task board (add, set priority, cancel) and standing orders (toggle, edit amounts).
* **Build:** blueprints you can place (greyed out if the tier is too low), with costs. Choosing one starts placement mode with the same ghost footprint used for barns.
* The existing **Stockpiles** section stays, filtered to the selected town.

### 8.2 In the world
* **Tap a pony** (`ponyCommandUI.js`): add **Work…** (a quick job picker), **Home…** and **Visit me**, next to Follow and Stay.
* **Press F at a work building:** opens that building's card from the Ledger.
* **Labels:** a working pony's name tag shows a small job icon (an axe, an apple, a hammer).
* **Map and mini map:** town banners, town names, and a dot per worker if you zoom in.
* **Controller:** the Ledger has to work with the D-pad. Follow the patterns already in `padIcons.js` and `gamepadHints.js`.

### 8.2a Friends, not mounts (done)
- You are a pony, so nobody rides (`CONFIG.sim.ride.allowed: false`) and your own ponies never wear a leash (`CONFIG.sim.ponyLeash: false`). A gentled catch follows you.
- A pony left on its own (not following, no town / job / stall / pen) with you far away goes home after `CONFIG.sim.ponyAway.after` seconds. It is kept off the map in `AnimalSystem.away`, listed under **Known ponies** in the Town window, and saved with the world and the character (`away: true`). From there you can **Call back** (`ponyCall`) or pick a town (`townJoin`).
- Feeding: a tap with food in hand, or food dragged from the Bag or the item bar onto a pony (`feedPony { animal, slot }`). An apple heals and fills; other food fills and adds friendship.
- The **item bar** (`shared/itemBar.js`) has ten slots, and any item can go in any of them. It only points at your tools and Bag stacks, so the server protocol did not change.

### 8.2b Town jobs and moving in (done)
* A town resident's work site is its whole town (`_workSite`: the town centre, radius up to 26). Other ponies, and guards, work round the spot where they got the job.
* **Helper** job: `_helperOrder` tries build, then farm, then gather and wood, putting first whichever of food and wood the town has less of. `work.cur` is the job it is doing at the moment.
* Unreachable targets go in `work.bad` for 45 s (`WORK_BAD_SECONDS`).
* Moving in: the 🏠 button on the pony tap bar (the town you stand in), and Move in / ✕ chips on each card in the Towns tab. The Town window pauses its rebuild during a tap and while a picker is open.
* Player pegasus flight (`PlayerFlight`), pony speech bubbles (`ponySay` events, `_ponyChatterTick`).

### 8.3 Commands (client → server)
Add these to `clientGame.js` and the `gameServer.js` switch, and handle them in a new mixin `shared/townCommands.js`. The **host's server decides everything**: check ownership (`a.owner === id`), distance where it matters, tier unlocks and costs.

```
{ type: 'townAssign', animal, town, house?, work? }      // also used to un-assign (null)
{ type: 'townMove',   animals: [...], town }
{ type: 'townTask',   town, op: 'add'|'cancel'|'priority', task }
{ type: 'townOrder',  town, op: 'add'|'edit'|'toggle'|'remove', order }
{ type: 'townBuild',  town, building, tx, ty, facing }    // places a blueprint
{ type: 'townFound',  tx, ty, name }                      // the Friendship Banner
{ type: 'townQueue',  town, work, recipe, count }          // a crafting building's queue
```

**Multiplayer:** a town has a `founder` (a player key). Only the founder and the host can change it. Friends can deliver materials and take tasks. A friend's ponies can work in someone else's town only if the founder allows it (a *"Neighbours may help"* toggle).

### 8.4 Snapshot
Add `snapshot.towns` = a short summary of each town (tier, happiness, beds, stocks, tasks, orders), sent through a `ChangeGate` only when `townRev` changes. Worker ponies already travel as animals. Add `job` (a small number) and `carry` to the animal record so the client can draw the job icon and the load.

---

## 9. Saves

Add to `SaveData` (`shared/saveData.js`), clamping every field the way `stockpiles` is:

```js
towns: { <id>: { name (≤ 24 chars, cleaned), founder, center, radius, tier (1-5), happiness (0-100),
                 houses: {...}, works: {...}, orders: [≤ 32], tasks: [≤ 64], ledger } },
blueprints: { <tileKey>: { town, type, facing, delivered: { item: n }, hours } },
```

The pet record keeps `town` (`id`, `house`, `work` and `xp` only. A task is temporary and starts again at load). Bump the save `v`. **An old save gets the Meadows town made automatically**, with the villagers' current homes registered as its houses. Add `tools/test-saves.js` cases for an old save, a new save and a broken save.

---

## 10. Order of work (milestones)

Each milestone can be played and tested on its own. Merge them in this order:

| # | Milestone | Main files | Size |
|---|---|---|---|
| 1 | ✅ **Pony villagers** (done): the 12 NPCs and the Round-Up rival are ponies (`data/ponies/villagers.js`, `npm run test:villagers`). There is no dialogue portrait to change; the dialogue window has none. | `data/ponies/villagers.js`, `data/npcs/*`, `renderer.js`, `dialogueUI.js`, `pixelPony.js` | S |
| 2 | ✅ **New characters, part 1** (done: legends and villagers in `data/ponies/legends.js` and `data/npcs/*`, `npm run test:friends`): Starlight Glimmer (her Friendship School helps Meadowbrook's blank flanks find their marks sooner), Zecora (a zebra, with stripes drawn by `mlpPony.js`), Trixie (travels with the Travelling Merchant's wagon), Big Mac, Granny Smith, the three Crusaders (in the Apple Kingdom), Derpy, Cheerilee | `legends.js`, `data/npcs/*`, `pixelPony.js` | M |
| 3 | ✅ **Towns core** (done, `shared/townSystem.js`, `npm run test:towns`): `map.towns` (Meadowbrook from the village), `map.townInfo` summaries sent with the stockpiles, `a.town = {id, house}`, the Pony Cottage and Family House as homes with beds, camping, tiers by residents, the Towns tab and a home picker on each pony card, ponies sleeping indoors (seen or not), saves. Still to do: happiness that does something, moving a town's centre. Was: the `map.towns` model, the Meadows made from the village, `a.town`, saves, snapshot, the Ledger "Ponies" tab with home assignment, ponies sleeping indoors | new `shared/townSystem.js`, `saveData.js`, `snapshotBuilder.js`, `townUI.js` | M |
| 4 | ✅ **Jobs v1** (done, `shared/workSystem.js`, `npm run test:work`): woodcutter, gatherer, farmer and builder ponies work round the spot where they got their job, haul to the stockpiles within 24 tiles, sleep 21:00-6:30, and do one piece of work every 15 s while out of sight. A Granary (`stockpile_food`) holds food and seeds. Still to do from this row: towns and homes (`a.town`). Was: the worker state machine, target reservation, carrying, bulk settling when nobody is near | new `shared/workSystem.js`, `animalSystem.js`, `treeSystem.js`, `forageSystem.js` | L |
| 5 | ✅ **Building projects** (first part done): any station with a recipe can be planned from the Town window's Build tab; builder ponies fetch its recipe from the stockpiles and build it; you can deliver from your bag or call it off (materials go back). Blueprints show in blue with scaffold poles and a progress bar. Still to do: cottages, lumber camp and forager's hut as new buildings. Was: lumber camp, forager's hut and granary as blueprints; the builder job; the Build tab | `buildSystem.js`, `structureSprites.js`, `pixelBuildings.js` | L |
| 6 | ✅ **Tasks and standing orders**, food and mood, the morning report (done: `townOrders.js`, `morningReportUI.js`) | `townSystem.js`, `sleepSystem.js`, `townUI.js` | M |
| 7 | ✅ **The Apple Kingdom** (done: `shared/layers/appleKingdom.js` places the plot in the Orchard from the seed, with roads, orchard rows, the Farmhouse, Granary and cottages; the barn and two cottages start as repair projects; Applejack gives *Applebuck Season* and *Raise the Barn*; `shared/appleHarvest.js` adds the Apple Silo, the Cider Mill and the Apple Stand (older worlds get them too), Big McIntosh, Granny Smith and Apple Bloom, and the Apple Harvest Festival on the last day of autumn; `npm run test:harvest`). Was: the `townSites.js` layer, the town plan, ruined-then-restored buildings, the Apple family, the *Applebuck Season* quest | new layer, `data/towns/apple_kingdom.js`, `data/quests/*`, `grids.js` | L |
| 8 | ✅ **Founding towns** (done: the Friendship Banner founds a named town 40+ tiles from another, ponies can be moved to it, trade routes and self-planned cottages in `townTrade.js`): the Friendship Banner, moving ponies between towns, trade routes, towns placing their own cottages | `townSystem.js`, `townCommands.js` | M |
| 9 | ✅ **Crafting buildings** (done: `workshopSystem.js`, the Artisan job): sawmill, bakery, cider mill, workshop recipe queues. Later: the Bakery also bakes muffins, cupcakes, cookies, haybread, berry tarts and carrot cake, ponies eat baked treats first at lunch (happier), and Meadowbrook has a Bakery shop of its own run by Bramble (`data/buildings/village_bakery.js`, `npm run test:bakery`). Then: profession levels for working ponies and levels for workshops and village shops (`craftLevels.js`, `npm run test:levels`) | `craftingSystem.js`, `recipeDefs.js` | M |
| 10 | ✅ **Flavour** (done: cutie marks earned at work and best friends in `ponyFlavour.js`, the Weather Pony job, the Travelling Merchant's wagon in `merchantSystem.js`; bat raids and shapeshifters were the night raids; the festival comes with milestone 7): cutie mark quests, friendship pairs, the festival, Trixie's wagon, night raids, the weather team | various | M |

### Tests to add (`tools/test-*.js` + `package.json` scripts)
* `test:villagers`: every NPC is a pony, no villager variety ever spawns wild or gets bred.
* `test:towns`: assign and unassign, bed limits, moving between towns, save round-trip, tier changes.
* `test:work`: a woodcutter fells a real tree and the logs reach the stockpile; two workers never take the same target; bulk settling makes about the same yield as simulated walking (within ±15%).
* `test:orders`: a "keep above" order adds a task when stock drops and stops when it's met.
* `test:appletown`: across 50 seeds the Apple Kingdom never overlaps a cliff, gateway or water, and every door can be reached.
* `bench:server`: 300 working ponies, ticks under budget (compare with the current `bench-ponies.js` numbers).

---

## 11. Decisions for you

1. **Town name for the starting village.** "Ponyville Meadows", something original, or keep "the village"?
2. **Can characters who join your town be ridden?** The plan says no (they're friends, not mounts). Their legendary copies from Dev settings stay rideable.
3. **How strict is food?** The plan: no food means slower work and lower mood, never a pony leaving or getting hurt. It's a cosy game.
4. **Can towns place buildings without asking?** The plan: on by default, with a toggle per town.
5. **Where does the starting village fit?** It becomes town #1, and its houses can later be upgraded into Family Houses.
