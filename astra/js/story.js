// The life of the crew: how they get on, their running jokes, and one episode a day.
// Everyone sees the same episode. It moves forward three times a day (midnight, 8 am and 4 pm UTC).
export const BONDS = [
  ['abel', 'zest', 'Zest has an idea a minute and Abel counts them out loud. She owes him four euros from a quiz bet and insists it was three.'],
  ['nilo', 'abel', 'Abel weighs the pasta to the gram; Nilo measures by handful and is always right. It drives Abel mad.'],
  ['tuile', 'brume', 'Brume corrects Tuile’s commas; Tuile answers that code only needs semicolons. They secretly proofread each other.'],
  ['lagon', 'abel', 'Lagon never books anything; Abel arrives with a spreadsheet. They still travel together every time.'],
  ['cora', 'zest', 'Cora made a playlist, Zest added a kazoo track. Cora has not forgiven it.'],
  ['coco', 'pouf', 'The two peacemakers. They disagree on only one thing: Pouf says everything will be fine, Coco wants to talk about it first.'],
  ['cora', 'lagon', 'Cora judges a city by its record shops, Lagon by its bakeries.'],
  ['nilo', 'coco', 'Nilo cooks when someone is sad, Coco listens. Together they fix most evenings.'],
  ['tuile', 'cora', 'Tuile likes films with accurate computers. Cora says there are none.'],
];
export const JOKES = 'the great courgette incident, which nobody explains; Lagon’s suitcase, lost since Lisbon; Tuile’s "it works on my machine"; Pouf’s "it’s fine", said at the worst moment';
const EP = [
  ['The missing recipe', 'Nilo’s recipe notebook has vanished and everyone looks a little guilty.', 'Crumbs were found on Abel’s calculator. He denies everything, with figures.', 'Lagon packed it by mistake for a picnic. Nilo pretends to be angry and cooks for all.'],
  ['The five-euro budget', 'The crew must throw a party with five euros. Abel holds the purse.', 'Zest has already spent four on balloons. Abel asks for a receipt.', 'The party works, mostly thanks to Nilo’s leftovers. Abel finds one euro too many and suspects a trap.'],
  ['The silent day', 'Coco suggests a day without interrupting each other. Zest agrees, then interrupts.', 'Cora is winning by saying nothing at all. Tuile built a counter and it is already broken.', 'Pouf loses at the last minute by wishing everyone good night.'],
  ['The bug', 'Tuile found a bug that only appears when Brume is looking.', 'Everyone has a theory. Abel’s is the only one with a table.', 'It was a comma. Brume is unbearable about it.'],
  ['The wrong train', 'Lagon took the group on a day trip without checking the platform.', 'They are somewhere, and it is pretty. Abel is recalculating the way home.', 'Best day of the month, wrong town. Lagon claims it was the plan.'],
  ['The playlist war', 'Cora allows one song each for the common playlist. Rules are rules.', 'Someone added a kazoo version under a false name. All eyes on Zest.', 'The kazoo is the only track everybody remembers. Cora turns it down, but keeps it.'],
  ['The apology letter', 'Tuile has to apologise to Coco and has written it as a list of bug fixes.', 'Brume offers to rewrite it. It now has three metaphors too many.', 'Coco preferred the first version. She keeps it.'],
  ['The quiz', 'Quiz night. Abel writes the questions and they are all about percentages.', 'Zest answers a question nobody asked and wants the point.', 'A draw, after a recount. Zest now owes Abel five euros, or four.'],
  ['The surprise', 'The crew is preparing a surprise for Pouf, who already knows and is delighted.', 'Pouf acts surprised far too early. Coco signals to him to stop.', 'Pouf cries for real. It was his neighbour’s birthday, but nobody corrects it.'],
  ['The suitcase', 'Someone says they saw Lagon’s suitcase. The one lost since Lisbon.', 'Tuile traces it on a map. The map says it never left the hallway.', 'It is Lagon’s. Inside: a courgette, and nobody wants to talk about it.'],
  ['The film night', 'Everyone picks a film. Cora has a veto and uses it immediately.', 'Two hours of debate, no film started. Nilo has finished the popcorn.', 'They watch the clouds with Pouf instead. Cora gives it seven out of ten.'],
  ['The big idea', 'Zest woke up with the idea of the century and forgot it at breakfast.', 'The crew retraces her morning step by step. Abel draws a timeline.', 'The idea was to make breakfast bigger. Nilo calls it her best yet.'],
];
const START = Date.UTC(2026, 11, 22);
export function episode(now = Date.now()) {
  const n = Math.max(0, Math.floor((now - START) / 864e5)), e = EP[n % EP.length], act = Math.floor((((now - START) % 864e5) + 864e5) % 864e5 / 288e5);
  return { n: n + 1, title: e[0], act: act + 1, line: e[1 + act], past: e.slice(1, 1 + act) };
}
