// Secret Santa draw.
// Usage: node tools/draw.mjs <admin-response.json> <out-pairs.json>
// Shuffles everyone into one big loop (A -> B -> C -> ... -> A), so nobody
// draws themselves and there are no closed two-person swaps.
// Prints only a count, never the pairs.
import { readFileSync, writeFileSync } from 'node:fs';
import { randomInt } from 'node:crypto';

const [, , inPath, outPath] = process.argv;
if (!inPath || !outPath) { console.error('usage: draw.mjs <in.json> <out.json>'); process.exit(1); }

const data = JSON.parse(readFileSync(inPath, 'utf8'));
const people = (data.people || data).filter(p => p && p.email);
const seen = new Set();
for (const p of people) {
  const e = p.email.toLowerCase();
  if (seen.has(e)) { console.error('Duplicate email: ' + e); process.exit(1); }
  seen.add(e);
}
if (people.length < 3) { console.error('Need at least 3 people, have ' + people.length); process.exit(1); }

// Fisher–Yates with crypto randomness.
const order = people.slice();
for (let i = order.length - 1; i > 0; i--) {
  const j = randomInt(i + 1);
  [order[i], order[j]] = [order[j], order[i]];
}

const pairs = order.map((giver, i) => {
  const receiver = order[(i + 1) % order.length];
  return {
    giver: { name: giver.name, email: giver.email },
    receiver: { name: receiver.name, email: receiver.email, wishlist: receiver.wishlist || '' },
  };
});

// Sanity checks: nobody gets themselves, everyone gives once and receives once.
const norm = e => e.toLowerCase();
if (pairs.some(p => norm(p.giver.email) === norm(p.receiver.email))) throw new Error('self-match');
if (new Set(pairs.map(p => norm(p.receiver.email))).size !== pairs.length) throw new Error('duplicate receiver');

writeFileSync(outPath, JSON.stringify({ budget: data.budget || null, pairs }, null, 2));
console.log(`Drew ${pairs.length} pairs in one loop. Saved to ${outPath}.`);
