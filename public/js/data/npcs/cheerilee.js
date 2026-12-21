'use strict';
/* DATA - NPC: Cheerilee, the schoolteacher of Meadowbrook. She teaches the village foals beside the village green. */
Npcs.register({
  id: 'cheerilee', name: 'Cheerilee', role: 'Schoolteacher', pony: 'cheerilee',
  home: { x: 12.5, y: 22.5 }, radius: 2.2,
  tastes: { loves: ['apple_pie', 'carrot'], likes: ['apple', 'blueberry', 'bread'], dislikes: ['fang'] },
  talk: [
    { min: 1, lines: ['Good morning! Class is outside today: it is far too nice to sit indoors.', 'Every pony has a talent. Sometimes it just takes a while to find it.'] },
    { min: 3, lines: ['The Crusaders? Oh, they are a handful. A wonderful handful.', 'Lesson for today: friends help friends finish their chores.'] },
    { min: 7, lines: ['You would make a fine teacher, {friend}.'] },
    { min: 13, lines: ['Gold star for you, {friend}. For being a wonderful friend.'] }
  ]
});
