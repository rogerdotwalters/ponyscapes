# Autonomous Towns — Roadmap

Goal: towns that run on their own. Ponies keep a daily schedule of work, meals, school and free time. They earn wages and keep them in a
bank, buy ingredients, cook and eat. They farm and gather, and they breed livestock. They make friends, marry, have foals, and grow up and
grow old over several calendar years. The player founds towns and steers them; the ponies do the living.

This builds on what exists (see `docs/PONY_TOWNS_DESIGN.md`):

| What | Where |
|---|---|
| Towns, homes, residents | `townSystem.js` |
| Jobs and work | `workSystem.js` |
| Standing orders and the noon meal | `townOrders.js` |
| Workshops | `workshopSystem.js` |
| Shops | `shopSystem.js` |
| Fields | `farming.js` |
| Stable breeding | `stableSystem.js` |
| Birthdays and parties | `partySystem.js` |
| Seasons and the calendar | `seasons.js` |

All simulation runs in `GameServer` mixins (`public/js/shared/*.js`, one `_xxxTick` per system in `GameServer.step()`).

## Time scale

- One game day is about 9.6 real minutes.
- One season is 20 days.
- One **year is 80 days, about 12.8 real hours of play** (the Admin page changes the season length).
- Life stages by age in calendar years:

| Stage | Ages | What they do |
|---|---|---|
| Foal | 0–1 | stays at home or by a parent, plays |
| Filly / colt | 1–4 | goes to school, plays |
| Adult | 4–16 | works, can marry |
| Elder | 16+ | retires: hobbies, mentoring |
| Old age | 24+ | a chance each year to "retire to the Evergreen Meadows" (leaves the world gently: a memorial on the calendar) |

A pony's birth day is `a.born`, an absolute game day saved with the pony. Ponies with no birth day (all existing ones) get an adult age
derived from their id when they first live in a town.

## Daily schedule

The schedule is set by hour and by day of the week. A week is 7 days and days 6 and 7 are rest days.

| Hours | Adult (working day) | Adult (rest day) | Child | Elder | Foal |
|---|---|---|---|---|---|
| 21:00–6:30 | sleep | sleep | sleep | sleep | sleep |
| 6:30–8:00 | breakfast | breakfast | breakfast | breakfast | breakfast |
| 8:00–12:00 | **work** | free time | **school** | free time | play |
| 12:00–13:00 | lunch | lunch | lunch | lunch | lunch |
| 13:00–17:00 | **work** | free time | school until 14:00, then play | free time | play |
| 17:00–20:00 | free time | free time | play | free time | play |
| 20:00–21:00 | dinner | dinner | dinner | dinner | dinner |

Notes:
- Guards keep their own shifts and parties override free time.
- Volunteers for town orders only step in during work hours.
- Meals happen at home if the pony has a home, otherwise at the town square.
- Free time goes to the town square, a friend's house, the park, a shop, or a hobby (fishing, painting).

## Milestones

Each milestone ships on its own and comes with a `tools/test-*.js` suite, docs, a browser check, and a commit.

### M1 — Life clock and schedules (done: `townLife.js`, `tools/test-life.js`)
- `townLife.js`:
  - `Life` covers ages, stages, the week, and `blockAt(stage, hour, day)`.
  - Its server mixin provides `_lifeTick` (gives every town pony a birth day and announces when one grows up) and `_lifeBlock(a)`.
- Work gating:
  - A town pony works only in its `work` block. Outside it, the pony walks home for meals and to the square for free time. The status
    line says so ("Lunch at home", "Free time", "At school").
  - Ponies seen by a player and ponies off screen follow the same schedule.
- Children and elders never take a job. A foal born in a stable keeps the existing 5-minute grow-up timer: town ageing is calendar based.
- Client:
  - The Town window resident list shows age, stage and the current activity.
  - The calendar header shows "Rest day".
- Save: `born` goes in the save.
- Test: `test-life.js`.

### M2 — Needs: hunger and meals in town (done: `townNeeds.js`, `tools/test-needs.js`)
- Per-pony `hunger` (0–100) for town ponies, independent of the stable `ponyCare` toggle. It drains through the day and is filled at meals.
- Each meal block, a pony eats from its **home pantry** first, then the town Granary.
- A hungry pony works slower and is unhappy. A starving pony stops working and goes looking for food.
- Town happiness takes in average hunger, and a meal eaten together adds a mood bonus.

### M3 — Wallets, wages and the Bank (done: `townBank.js`, `tools/test-bank.js`)
- `a.purse` holds a pony's copper coins, saved.
- **Wages:** each finished work piece pays the pony from the **town treasury** (`town.treasury`). The treasury is filled by:
  - shop sales and trade routes,
  - taxes on sales (a small percentage),
  - the player's deposits.
- **Bank** building (new structure, Village tier):
  - Ponies deposit savings above a pocket amount, earn small daily interest and withdraw to buy.
  - The player can see balances, deposit to the treasury and take out loans for building projects.
- Town window: a Treasury tab with income, wages, savings and a 7-day chart.

### M4 — Market: buying ingredients (done: `townMarket.js`, `tools/test-market.js`)
- Shops and the Granary stall sell to ponies. Shop stock comes from town stockpiles, and the town is paid.
- Each pony keeps a **home pantry** (`home.pantry`, per house). In free time or on the way home it buys what it lacks for tomorrow's
  meals: a shopping list from its favourite recipes and its budget.
- Prices follow supply. A Granary that is short raises prices, and the morning report notes it.

### M5 — Home cooking (done: `townKitchen.js`, `tools/test-kitchen.js`)
- Each home gets a kitchen (cottages have one; the Family House has a bigger one).
- At dinner the pony cooks from its pantry using the `COOK_RECIPES` (`recipeDefs.js`). A cooked meal fills more and lifts happiness more
  than raw food.
- Cooking skill grows like profession XP. A pony has a favourite dish (from its look hash) and asks to buy its ingredients.
- The Bakery and Cider Mill sell treats. On rest days, families buy a treat.

### M6 — Farming autonomy (done: `townFarm.js`, `tools/test-farm.js`; a Greenhouse building was added for winter)
- Farmer ponies plan fields by season and demand. They choose crops from `crops.js` for what the town is short of, buy seeds from the
  treasury, keep seed in the Granary for next season, and rotate fields.
- Winter: farmers tend greenhouses, if built, or do other work.

### M7 — Livestock and ranching (done: `townRanch.js`, `tools/test-ranch.js`)
- As built: hens (eggs), sheep (wool) and goats (milk, a new food). There is no cow yet: it needs its own sprite. The existing Barn (or a
  stable) beside a pasture is its shelter: sheltered animals keep producing in winter. There is no separate Coop building. Water is not
  tracked; food is hay, grain or vegetables from the town's stockpiles, or grass in a roomy pasture.
- New **Pasture** (a fenced area recognised by `penSystem.js`) and a **Coop** / **Barn** link.
- Livestock (chickens, sheep, goats, cows) is bought from the wagon or tamed:
  - It needs food and water from the Granary.
  - Each animal produces eggs, wool or milk daily into the stockpiles.
  - Two adults of a kind in one pasture, with space and food, breed (a gestation timer, then a young animal that grows up over days).
- New job: **Rancher**, which feeds, collects, shears and herds animals back in at night. A pasture has a capacity; the surplus is sold
  to the market.

### M8 — Friendships and courtship ✅ done
- Daily interactions in free time and at work (sharing a job, sitting together at meals) build `bond` between pairs (`a.pals` is extended).
- Bond levels: Acquaintance → Friend → Best friend → Sweetheart (for compatible adults: neither married, both adults). Speech bubbles and
  calendar notes show the milestones.
- Sweethearts go on dates in free time: a picnic, the fountain, a walk.
- *As built (`townFriends.js`, `tools/test-courtship.js`):* bonds grow an hour at a time from work, free-time chats (old friends picked more
  often), play, and dinner with housemates. Friend at 6, best friend at 12, sweetheart at 20 for a grown, single mare and stallion of one town who are
  not close family (pedigree kinship under 1/16); only a mare and a stallion court. Dates are every rest day and
  some weekday evenings: a picnic on open grass, a walk round town, or the sunset in the square (there is no fountain yet). Milestones show
  as bubbles, notices (best friends and sweethearts), town log lines and 💕 marks on the calendar. Bonds now survive a save, by pedigree id.

### M9 — Weddings and households ✅ done (`townFamily.js`, tests: `tools/test-weddings.js`)
- Sweethearts who have courted for `WED.court` days with a bond of `WED.bond` may get **engaged** on a date ("Will you marry me?" / "Yes!").
  - The wedding is set `WED.ahead` days later (`a.wed`), and goes on the calendar (💍) and in the Town window.
  - The town's Bakery is asked for a cake: the best Bakery recipe its level allows (carrot cake, berry tart, cupcakes, apple pie).
- On the day, the town throws a **wedding** (the party system with `P.wedding`):
  - an arch, white and pink bunting, a tiered cake;
  - the bride in a Wedding Gown and the groom in a suit;
  - vows at `PARTY.start`, then they are married (`a.spouse`);
  - the cake comes out of the stockpiles, and a player who comes gets a slice.
  - A missed wedding day ends in a quiet wedding the next morning.
- Newlyweds move into a free **Family House**. With none free, they share whichever home has a bed, and the town plans a Family House
  (if it has a Builder and plans its own homes); they move in once it is built.
- **Households** are worked out from homes and marriages (`Households.of`), not stored: a home's ponies share its pantry, and a married pair
  under one roof shares its food money at the market.
- Married ponies never court anyone else. Marriages, engagements and courting days are saved by pedigree id.

### Between M9 and M10: work flow, conversations, blueprints and paths ✅ done (`townPaths.js`, `blueprintUI.js`, tests: `tools/test-blueprints.js`)
- Work flow: working ponies ask for a way round a wall as soon as one is in the way, not once they are stuck; they are never pulled into a flock;
  a long path is followed long enough to walk it. A gatherer prefers what grows near the town, looks farther out before saying "nothing ripe",
  and unloads a part-full bag first when the next job is far. Builders fetch from any stockpile in their town. Measured: about 60% more
  deliveries from gatherers in the same time.
- Conversations: two ponies talk in 2 or 3 lines, in turn, about what fits (`PonyTalk` in `data/ponies/chatter.js`, `_chatPick`): meeting,
  friends, best friends, sweethearts, married couples, the other pony's job, the hour, the weather, the season, hunger, dear food, a raid, a
  coming wedding or birthday, a couple in town. Names are filled in and the same talk is not heard again soon.
- Blueprints: a planned building is a ghost you move with the arrows and turn with Q/E (the big buildings have east-facing types: `<type>_e`),
  then set with Build. Red, with the reason, when it is blocked. Nothing big goes on a road or a path, nor into another building or project. A
  project nobody has brought anything to can still be moved (✥ Move in the Town window).
- Paths: every home and workshop door gets a cobbled path to the nearest road (or the town's middle), laid by the town when it is built.

### Town events ✅ done (`townEvents.js`, `eventSprites.js`, tests: `tools/test-events.js`)
Holidays on the calendar, once a year each, in every town with ponies of yours (Meadowbrook always), 10:00 to 15:00 (setup from 9:00), so a
birthday party can still be thrown the same evening. They run on the party engine (`this.parties['ev:<town>']`, `P.event`, `P.hours`):
- 🌱 Farm Day (spring): the ponies plant round the green, every field in town is watered, a visitor gets seeds of the season.
- 🐰 Bunny Catching Day (spring): bunnies hop on the green; players and ponies run into them to catch them; a coin a bunny, a Blue Ribbon for the best.
- 🍦 Ice Cream Day (summer): an ice cream cart; the ponies queue for cones and eat them on the grass; a cone for a visitor.
- 🏆 Game Day (summer): foot races one after another; stand at the start flag to race; every race winner gets a Blue Ribbon.
- 🎣 Fishing Day (autumn): on the shore nearest town; the ponies fish (their catch goes to the stockpiles); your fish count; most fish wins.
- ⛸️ Ice Skating Day (winter): an ice rink on the green with a cocoa stand and a snowpony; the ponies skate round it in scarves and take cocoa
  breaks; skate round the rink yourself to count laps: a coin a lap (up to 20), a Blue Ribbon for the most, and a mug of hot cocoa.
- 🍕 Pizza Day (autumn): a pizza oven and a long table; everypony sits down to eat (a bigger pizza when the town has flour or wheat).
- 🍎 The Apple Harvest Festival (appleHarvest.js) is on the calendar too.
The calendar marks each day with its icon (tap it for what happens), the Town window shows the event and the leaders, ponies hold a cone,
pizza, a rod, a trowel or a mug of cocoa, and they talk about the day.

### M10 — Foals and family life ✅ done (`townFoals.js`, tests: `tools/test-foals.js`)
- **Expecting:** every morning a married mare and stallion may find out they are expecting (`FOAL.chance` a day: about once a season once
  they can). They have to be grown up, live under one roof with a bed free, and their town needs food to spare (`FOAL.food` foods a resident
  in its Granary and pantries). A couple has at most `FOAL.max` young ones at home and waits `FOAL.gap` days between foals. The foal is due
  `FOAL.expect` days later (`a.due`): 🍼 on the calendar, in the Pony Book and in the Town window, and the owners and the town hear of it.
- **Birth:** on the morning it is due the foal is born at its parents' door.
  - Its looks come from both parents (`_foalLook`: genes, colours, hybrids), and so does its kind (`_foalKind`, shared with the stable) and its
    family tree (`Pedigree.foalNode`).
  - It belongs to the mother's owner and lives in its parents' home (`a.mother`, `a.father`).
  - Its birthday is the day it was born (`a.bday`, used by `Birthdays.dayOf`). 👶 on the calendar, hearts and "A foal!" where it is born.
  - It grows up by calendar years (townLife.js): a foal in its first year, then a young pony who goes to school, grown up at 4. It is drawn
    smaller while young (`a.young`, from 0.58 at birth to full size at 4).
- **Family life:**
  - A foal stays by its mother (else its father) while she is in town ("With Mom").
  - On school days one parent walks the young ones to school (`FOAL.walk`, 7:24 to 8:09): "Walking Pip to school" / "Walking to school
    with Mom". At the schoolyard they say goodbye ("Have a good day at school, Pip!" / "Bye, Mom!").
  - The family eats dinner together: a parent cooks, and the young ones share the family pot (`FOAL.share` of a helping), taking nothing more
    from the pantry.
  - Parents and young ones talk like family ("Eat your carrots, Pip." / "But Mom..."). The town talks about a couple expecting and about a
    new foal.
- **Saves:** `a.mother` and `a.father` by pedigree id, plus `a.due`, `a.foalD` and `a.bday` (townFriends.js `_friendsSave`).

### M11 — School and growing up
- **School** building (Hamlet tier), with a teacher job (an adult with Teacher profession XP).
- Children attend on working days. Lessons grow `skills` (a small head start in up to two professions) and a love of a subject that
  becomes the pony's preferred job.
- At 4 years old, a pony graduates (a calendar event and a small party) and picks a job by preference and town need. Its cutie mark can
  come soon after.

### M12 — Elders and generations
- Elders retire from work. They mentor (a bonus to apprentices' XP), garden, tell stories at the square, and get a pension from the
  treasury.
- Old age: past 24 years, there is a small yearly chance that the pony gently retires to the Evergreen Meadows: it leaves the world, its
  savings go to its family, and a memorial note goes on the calendar.
- A family tree view uses `ponyPedigree.js`.

### M13 — Town brain and balance
- The town brain plans:
  - which buildings to request (houses for families, a school when children arrive, a bank when coins pile up),
  - job quotas,
  - and treasury spending.
  The player approves or sets an "autonomy" level per town.
- An Admin page for every number: tick rates, wages, interest, hunger drain, the marriage chance, and fertility.
- A long simulation test runs 3 game years headless and checks that the town stays alive and fed and that the population is stable.

## Rules for each milestone (instructions)

1. **Design:** read this file and `PONY_TOWNS_DESIGN.md`. Keep new pony fields on the animal, sanitised in `saveData.js`, exported in
   `serverOwned.js` `_exportOwnedPets` and restored in `_restoreOwnedPets`.
2. **Server:** create a new `public/js/shared/<system>.js` with `Object.assign(GameServer.prototype, {...})`. Add its `_tick` to
   `GameServer.step()` and its script tag to `public/index.html` in dependency order (`tools/headless.js` loads that order).
3. **Ponies seen and unseen:** each behaviour needs both paths:
   - `_townThink` / `_workThink` for ponies a player can see,
   - and the 1-second / 15-second off-screen ticks.
4. **Client:** the Town window and the calendar show the new state. Speech bubbles (`ponyChatter.js`) give it voice.
5. **Test:** add `tools/test-<system>.js` (headless, `assert`) and a script for it in `package.json`. Run the town suites (`towns`,
   `work`, `orders`, `party`, `arrivals`, `saves`) before committing.
6. **Check in the browser:** load the game with a town, set the clock with `GameSettings.setClock`, take screenshots, and check for page
   errors.
7. **Commit** with a message naming the milestone, then push.
