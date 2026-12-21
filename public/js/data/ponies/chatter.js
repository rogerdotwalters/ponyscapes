'use strict';
/* DATA - what ponies SAY: short lines in a speech bubble over their heads (shared/ponyChatter.js picks them, the client draws the bubble).
 * Each key is a moment or a mood; a line is picked at random. `chats` are little two-line conversations between two ponies standing together:
 * the first pony says [0], the other answers [1] a moment later. Keep lines short: a bubble wraps at about 25 letters a line. */
const PonyChatter = Object.freeze({
  follow:   ['Right behind you!', 'Lead the way!', 'Coming!', 'Where are we off to?', 'Wait for me!'],
  stay:     ['I\'ll wait right here.', 'Okay, I\'ll stay put.', 'See you soon!', 'I\'ll keep this spot warm.'],
  fed:      ['Yum!', 'Mmm, delicious!', 'Thank you!', 'Crunchy!', 'That hit the spot.'],
  healed:   ['I feel better already!', 'Ahh, much better.', 'Good as new!'],
  pet:      ['Hee hee!', 'That tickles!', 'Aww, thanks.', 'More, please!', '*happy whinny*'],
  called:   ['You called? Here I am!', 'I missed you!', 'Back again!'],
  main:     ['Best friends forever!', 'Wherever you go, I go!'],
  arrive:   ['Hello! I heard this was a lovely place.', 'Is there room for one more?', 'What a happy town!', 'I came a long way to live here!'],
  town:     ['A new home!', 'I like it here.', 'Time to settle in!'],
  settled:  ['Okay... I trust you now.', 'Friends?', 'I\'ll come with you!'],
  job:      ['On it!', 'Leave it to me!', 'Time to get to work!'],
  wood:     ['Timber!', 'Chop, chop!', 'This one\'s a big one.'],
  balloons: ['One more balloon for the party!', 'Pop! ...oops. Again!', 'Pink, blue, yellow... all of them!', 'You can never have too many balloons.'],
  sew:      ['Measure twice, stitch once.', 'This one will be fabulous, darling!', 'A little ruffle here...', 'Who wants a new dress?'],
  apples:   ['These apples are perfect!', 'One for the basket, one for me...', 'Apple-picking time!', 'Mind the branches!'],
  rocks:    ['Heave-ho!', 'This rock looks sturdy.', 'Stones for the builders!', 'Clay on my hooves again.'],
  gather:   ['Ooh, berries!', 'Found some!', 'My basket\'s getting heavy.'],
  farm:     ['Grow, little seeds!', 'The carrots look great.', 'Dirt on my hooves again!'],
  build:    ['Measure twice, hammer once!', 'Almost done!', 'Hand me a plank?'],
  guard:    ['All quiet out here.', 'No bats on my watch!', 'Keeping an eye out.'],
  hungry:   ['My tummy is rumbling...', 'Got any apples?', 'I could eat a whole orchard.'],
  night:    ['It\'s getting late...', 'Look at all the stars!', '*yawn*'],
  morning:  ['Good morning!', 'What a lovely day!', 'Rise and shine!'],
  rain:     ['My mane is getting soaked!', 'Puddles! Yay!'],
  raid:     ['Bats! Protect the apples!', 'Shoo! Go away!', 'Not our apples!'],
  dressed:  ['How do I look?', 'I feel so fancy!', 'It fits perfectly!', 'Twirl!', 'Ooh, so pretty!'],
  setup:    ['Hang the streamers higher!', 'Balloons, check!', 'Who has the cake?', 'Shh, it\'s a surprise!', 'A little to the left...'],
  party:    ['Best party ever!', 'Pass the cake!', 'Woo-hoo!', 'I love this song!', 'Let\'s dance!', 'Look at the balloons!', 'Cake time!'],
  birthday: ['A party for me?!', 'You all remembered!', 'This is the best birthday!', 'Thank you, everypony!', 'I\'m so happy!'],
  dance:    ['Dance with me!', '*twirl*', 'Hoof in the air!', 'Spin, spin, spin!', 'Wheee!'],
  idle:     ['La la la...', 'Nice day, isn\'t it?', 'Hmm hmm hmm.', 'I wonder what\'s over that hill.', 'Have you seen any butterflies?', 'This grass is tasty.'],
  chats: [
    ['Nice day, isn\'t it?', 'The nicest!'],
    ['Want to race?', 'You\'re on!'],
    ['Did you hear about the bats?', 'Eek! Stay close.'],
    ['I love your mane!', 'Aww, thank you!'],
    ['What\'s for dinner?', 'Apples, I hope.'],
    ['Have you been to the Apple Kingdom?', 'The barn is huge!'],
    ['I had the strangest dream.', 'Tell me everything!'],
    ['Let\'s throw a party!', 'With cake!'],
    ['Do you think it will rain?', 'Only if the pegasi say so.'],
    ['Race you to the well!', 'No fair, you started first!']
  ]
});
