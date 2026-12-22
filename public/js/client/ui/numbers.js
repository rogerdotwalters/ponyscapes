'use strict';
/* CLIENT - numbers for young players. Every number has its word ("three") and its own colour (1 red, 2 orange, 3 yellow, 4 green, 5 blue, 6 purple,
 * 7 pink, 8 teal, 9 brown, 10 rainbow-gold) used the same way everywhere: the counting circles on the adventure card, the big numbers that pop up
 * when you find or shoo something, the coins counted out by tens at the end. Seeing "3", its colour and the word together helps learning. */
const Numbers = (() => {
  const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
  const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  const COLORS = ['#9aa0a6', '#e84a5f', '#f28c28', '#e8b400', '#3fae4a', '#2f8fe0', '#8a5ad6', '#e85aa8', '#18a8a0', '#a0673a', '#d4a017'];
  return {
    /** The word for a number (0..99, else the digits). */
    word(n) {
      n = Math.floor(n);
      if (n >= 0 && n <= 20) return WORDS[n];
      if (n > 20 && n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + WORDS[n % 10] : '');
      return String(n);
    },
    /** A number's own colour (1..10; bigger numbers use their last digit's, 10s are gold). */
    color(n) { n = Math.floor(Math.abs(n)); return n <= 10 ? COLORS[n] : COLORS[n % 10 || 10]; },
    /** The counting circles: a circle per thing, its number in it, lit (its colour, with the picture) once found. */
    circles(need, got, pic) {
      let out = '';
      for (let i = 1; i <= need; i++) out += `<span class="ncirc${i <= got ? ' on' : ''}" style="--nc:${Numbers.color(i)}">${i <= got && pic ? `<i>${pic}</i>` : ''}<b>${i}</b></span>`;
      return out;
    },
  };
})();
