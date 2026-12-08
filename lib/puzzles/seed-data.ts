// Hand-written test puzzles so the game is playable before AI drafting is set up.
//
// Format, one line per round: "Category: word, word, ..."
// A word fits its own line's category with fit 1, or "word~0.6" for a lower fit.
// "word@Other" or "word@Other~0.6" adds a fit for another category in the puzzle.
// The "Decoys" line holds words that fit no category.

import type { DraftPuzzle } from "./layout.ts";

export interface SeedPuzzle {
  date: string;
  theme: string;
  text: string;
}

export const SEED_PUZZLES: SeedPuzzle[] = [
  {
    date: "2026-12-07",
    theme: "Garden, kitchen and workshop",
    text: `
Vegetable: carrot, broccoli, spinach, onion, celery, cabbage, potato, pea, pumpkin~0.8, lettuce, radish, beet, cucumber
Bird: robin, sparrow, parrot, pelican, crane@Tool~0.5, swallow, owl, penguin@Ocean animal~0.6, flamingo, duck, hawk, peacock
Tool: hammer, wrench, saw, drill, pliers, screwdriver, chisel, shovel, rake, jack~0.7, file~0.8
Ocean animal: shark, octopus, whale, jellyfish, crab, lobster, seal, squid, starfish, sole, dolphin, seahorse
Furniture: chair, table, sofa, dresser, bench, stool, desk, wardrobe, bookcase, ottoman, cabinet, bed
Breakfast food: pancake, waffle, cereal, bagel, oatmeal, omelet, muffin, toast, yogurt, bacon, croissant, granola
Insect: ant, beetle, butterfly, cricket, dragonfly, mosquito, ladybug, grasshopper, wasp, moth, bee, termite
Shape: circle, square, triangle, oval, hexagon, star, diamond, heart~0.8, cube, cone, rectangle, pyramid
Job: nurse, plumber, chef, pilot, teacher, farmer, dentist, firefighter, lawyer, baker, mechanic, carpenter
Flower: tulip, daisy, rose, sunflower, lily, orchid, daffodil, lavender, poppy, iris, violet, marigold
Decoys: pencil, candle, mirror, stamp, castle, ticket, magnet, envelope, battery, statue, bridge, wallet, coin, poster, globe, crown, tent, puzzle, window, calendar, guitar, sock, helmet, train, cloud, river, mountain, planet
`,
  },
  {
    date: "2026-12-08",
    theme: "Everyday mix",
    text: `
Fruit: apple, banana, cherry@Color~0.5, pineapple, watermelon, coconut, pear, peach@Color~0.8, kiwi@Animal, orange@Color, lime@Color, plum@Color, lemon@Color~0.45, strawberry
Animal: tiger, rabbit, horse, eagle, dolphin, frog, bat@Sports gear, seal, turtle, zebra, owl, giraffe
Color: purple, green, yellow, silver, teal, crimson, beige, navy, gold
Sports gear: racket, helmet@Clothing~0.5, glove@Clothing, skis, puck, net, club, paddle, ball, skateboard@Vehicle~0.6, cleats@Clothing~0.7
Body part: elbow, knee, ankle, shoulder, wrist, chin, thumb, nose, hip, ear, organ~0.7@Musical instrument
Kitchen tool: whisk, ladle, spatula, grater, peeler, colander, tongs, pan, kettle, blender, knife, rolling pin
Musical instrument: violin, trumpet, flute, drum, cello, harp, banjo, tuba, piano, saxophone
Weather: rain, snow, hail, fog, thunder, sleet, drizzle, blizzard, tornado, breeze, frost, sunshine
Clothing: jacket, scarf, sweater, sock, hat, boot, shirt, skirt, vest, mitten, hoodie
Vehicle: truck, motorcycle, taxi, tractor, scooter, van, bus, train, helicopter, submarine, tram, ambulance
Decoys: pencil, ladder, candle, mirror, stamp, castle, ticket, magnet, envelope, battery, statue, bridge, carpet, lamp, wallet, coin, poster, sofa, fence, chess, novel, planet, map, clock, globe, crown, tower, tent, puzzle, stapler
`,
  },
  {
    date: "2026-12-09",
    theme: "Cold, sweet and far away",
    text: `
Dessert: cake, pie, brownie, cupcake, cookie, pudding, cheesecake, tiramisu, ice cream@Something cold, sorbet@Something cold, sundae@Something cold, donut
Farm animal: cow, pig, goat, sheep, chicken, turkey@Country, horse, donkey, duck, llama~0.6, rooster, goose
Country: France, Japan, Brazil, Italy, Kenya, Peru, Egypt, Chile, Spain, India, Greece, Mexico
Sport: soccer, tennis, golf, rugby, polo, cricket, boxing, swimming, baseball, archery, surfing, volleyball, judo
Something cold: ice, snowman, glacier, igloo, freezer, popsicle, icicle, penguin, frost, blizzard
Tree: oak, pine, maple, birch, willow, palm, cedar, elm, redwood, spruce
Toy: yo-yo, kite, doll, teddy bear, marbles, puzzle, slinky, rattle, blocks, balloon~0.8, spinning top
Dog breed: labrador, poodle, beagle, dalmatian, bulldog, collie, pug, terrier, greyhound, corgi, dachshund
Metal: iron, copper, silver, gold, tin, aluminum, zinc, nickel, lead, steel~0.8, bronze~0.8, titanium
Planet: Mars, Venus, Jupiter, Saturn, Uranus, Neptune, Earth, Mercury@Metal~0.9, Pluto~0.6
Decoys: pencil, candle, mirror, stamp, castle, ticket, envelope, battery, bridge, carpet, lamp, wallet, poster, sofa, fence, novel, map, clock, crown, tent, stapler, pillow, window, calendar, umbrella, ladder, chair, bucket, scissors
`,
  },
];

export function parseSeed(text: string): DraftPuzzle {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const roundLines = lines.filter((l) => !l.toLowerCase().startsWith("decoys:"));
  const decoyLine = lines.find((l) => l.toLowerCase().startsWith("decoys:"));
  const cats = roundLines.map((l) => l.slice(0, l.indexOf(":")).trim());
  const idx = (c: string) => {
    const i = cats.findIndex((x) => x.toLowerCase() === c.trim().toLowerCase());
    if (i < 0) throw new Error(`Unknown category "${c}"`);
    return i;
  };
  const words: DraftPuzzle["words"] = [];
  const parseFit = (s: string) => {
    const [name, fit] = s.split("~");
    return { name: name.trim(), fit: fit ? Number(fit) : 1 };
  };
  roundLines.forEach((line, r) => {
    for (const item of line.slice(line.indexOf(":") + 1).split(",")) {
      const parts = item.split("@");
      const own = parseFit(parts[0]);
      const fits = cats.map(() => 0);
      fits[r] = own.fit;
      for (const extra of parts.slice(1)) {
        const e = parseFit(extra);
        fits[idx(e.name)] = e.fit;
      }
      words.push({ text: own.name, round: r, fits });
    }
  });
  if (decoyLine) {
    const decoys = decoyLine.slice(decoyLine.indexOf(":") + 1).split(",").map((s) => s.trim()).filter(Boolean);
    // Spread decoys evenly across rounds.
    decoys.forEach((text, i) => words.push({ text, round: i % cats.length, fits: cats.map(() => 0) }));
  }
  return { rounds: cats.map((category) => ({ category })), words };
}
