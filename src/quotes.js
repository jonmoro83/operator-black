/* Quotes from history for the coach's message for the day (asked 2026-12-07: "a whole
   list of inspirational quotes from history. War, combat, battle, philosophy, survival,
   self-reliance etc").

   Only quotes whose words and source can be named. Old translations are the public-
   domain ones (George Long's Marcus Aurelius and Epictetus, Gummere's Seneca, Giles's
   Sun Tzu, Crawley's Thucydides, Whiston's Josephus, Graham's Clausewitz). `att: true`
   marks a line that is traditionally credited but not documented in the person's own
   words; the coach must say "attributed to" for those. Several famous lines are
   credited to the wrong person almost everywhere; where one is here, `by` names who
   actually said it.

   cat: war | discipline | philosophy | endurance | self | body */
export const QUOTES = [
  // ---- war, combat, battle ----
  { t: "Then we will fight in the shade.", by: "Dienekes of Sparta, told the Persian arrows would hide the sun", src: "Herodotus, Histories 7.226", cat: "war" },
  { t: "Come and take them.", by: "Leonidas, asked to give up his arms at Thermopylae", src: "Plutarch, Sayings of Spartans", cat: "war" },
  { t: "With your shield or on it.", by: "A Spartan mother, handing her son his shield", src: "Plutarch, Sayings of Spartan Women", cat: "war" },
  { t: "The Lacedaemonians do not ask how many the enemy are, but where they are.", by: "Agis II of Sparta", src: "Plutarch, Sayings of Spartans", cat: "war" },
  { t: "That city is well fortified which has a wall of men instead of brick.", by: "Lycurgus of Sparta", src: "Plutarch, Sayings of Spartans", cat: "war" },
  { t: "He is best who is trained in the severest school.", by: "Archidamus of Sparta", src: "Thucydides 1.84, Crawley translation", cat: "war" },
  { t: "Their exercises were unbloody battles, and their battles bloody exercises.", by: "Josephus, on the Roman army", src: "The Jewish War 3.5.1, Whiston translation", cat: "war" },
  { t: "Few men are born brave; many become so through care and force of discipline.", by: "Vegetius", src: "De Re Militari", cat: "war" },
  { t: "Let him who desires peace prepare for war.", by: "Vegetius", src: "De Re Militari, Book 3, preface", cat: "war" },
  { t: "To secure ourselves against defeat lies in our own hands, but the opportunity of defeating the enemy is provided by the enemy himself.", by: "Sun Tzu", src: "The Art of War 4, Giles translation", cat: "war" },
  { t: "In war the victorious strategist only seeks battle after the victory has been won, whereas he who is destined to defeat first fights and afterwards looks for victory.", by: "Sun Tzu", src: "The Art of War 4, Giles translation", cat: "war" },
  { t: "Everything is very simple in War, but the simplest thing is difficult.", by: "Carl von Clausewitz", src: "On War, Book 1 Ch. 7, Graham translation", cat: "war" },
  { t: "No plan of operations extends with any certainty beyond the first contact with the main hostile force.", by: "Helmuth von Moltke the Elder", src: "1871 essay on strategy", cat: "war" },
  { t: "In preparing for battle I have always found that plans are useless, but planning is indispensable.", by: "Dwight D. Eisenhower", src: "quoted in Richard Nixon, Six Crises (1962)", cat: "war" },
  { t: "I propose to fight it out on this line if it takes all summer.", by: "Ulysses S. Grant", src: "dispatch from Spotsylvania, 11 May 1864", cat: "war" },
  { t: "England expects that every man will do his duty.", by: "Horatio Nelson", src: "signal at Trafalgar, 21 October 1805", cat: "war" },
  { t: "I have not yet begun to fight.", by: "John Paul Jones", src: "off Flamborough Head, 1779, as remembered by his lieutenant", cat: "war", att: true },
  { t: "Damn the torpedoes! Full speed ahead!", by: "David Farragut", src: "Battle of Mobile Bay, 1864", cat: "war", att: true },
  { t: "Uncommon valor was a common virtue.", by: "Chester Nimitz, on the Marines at Iwo Jima", src: "communiqué, 16 March 1945", cat: "war" },
  { t: "Nuts!", by: "Anthony McAuliffe, answering the German demand to surrender Bastogne", src: "22 December 1944", cat: "war" },
  { t: "We're surrounded. That simplifies our problem.", by: "Lewis \"Chesty\" Puller", src: "Chosin Reservoir, 1950", cat: "war", att: true },
  { t: "I will either find a way or make one.", by: "Hannibal", src: "Latin tradition: aut viam inveniam aut faciam", cat: "war", att: true },
  { t: "Once more unto the breach, dear friends, once more.", by: "William Shakespeare", src: "Henry V, Act 3 Scene 1", cat: "war" },
  { t: "We few, we happy few, we band of brothers.", by: "William Shakespeare", src: "Henry V, Act 4 Scene 3", cat: "war" },
  { t: "I have nothing to offer but blood, toil, tears and sweat.", by: "Winston Churchill", src: "House of Commons, 13 May 1940", cat: "war" },
  { t: "Never give in, never give in, never, never, never, never—in nothing, great or small, large or petty—never give in except to convictions of honour and good sense.", by: "Winston Churchill", src: "Harrow School, 29 October 1941", cat: "war" },
  { t: "Fortune favors the brave.", by: "Terence", src: "Phormio (fortes fortuna adiuvat)", cat: "war" },
  { t: "Who dares wins.", by: "Motto of the Special Air Service", src: "SAS motto", cat: "war" },
  { t: "The only easy day was yesterday.", by: "Motto of the US Navy SEALs", src: "SEAL training motto", cat: "war" },
  { t: "Surrender is not a Ranger word.", by: "The Ranger Creed", src: "US Army Ranger Creed (1974)", cat: "war" },
  { t: "We don't rise to the level of our expectations; we fall to the level of our training.", by: "A modern military saying, often wrongly credited to the Greek poet Archilochus", src: "no ancient source", cat: "war" },

  // ---- discipline and practice ----
  { t: "Every habit and faculty is maintained and increased by the corresponding actions: the habit of walking by walking, the habit of running by running.", by: "Epictetus", src: "Discourses 2.18, Long translation", cat: "discipline" },
  { t: "No great thing is produced suddenly, since not even the bunch of grapes or the fig is.", by: "Epictetus", src: "Discourses 1.15, Long translation", cat: "discipline" },
  { t: "First say to yourself what you would be; and then do what you have to do.", by: "Epictetus", src: "Discourses 3.23, Long translation", cat: "discipline" },
  { t: "We become just by doing just acts, temperate by doing temperate acts, brave by doing brave acts.", by: "Aristotle", src: "Nicomachean Ethics II.1, Ross translation", cat: "discipline" },
  { t: "We are what we repeatedly do. Excellence, then, is not an act, but a habit.", by: "Will Durant, summing up Aristotle (not Aristotle's own words)", src: "The Story of Philosophy (1926)", cat: "discipline" },
  { t: "Dripping water hollows a stone.", by: "Ovid", src: "Letters from the Black Sea 4.10 (gutta cavat lapidem)", cat: "discipline" },
  { t: "When nothing seems to help, I go and look at a stonecutter hammering away at his rock, perhaps a hundred times without as much as a crack showing in it. Yet at the hundred and first blow it will split in two, and I know it was not that blow that did it, but all that had gone before.", by: "Jacob Riis", src: "The Making of an American (1901)", cat: "discipline" },
  { t: "Well done is better than well said.", by: "Benjamin Franklin", src: "Poor Richard's Almanack (1737)", cat: "discipline" },
  { t: "A journey of a thousand miles begins beneath one's feet.", by: "Laozi", src: "Tao Te Ching 64 (usually given as \"with a single step\")", cat: "discipline" },
  { t: "Do what you can, with what you've got, where you are.", by: "Squire Bill Widener, as quoted by Theodore Roosevelt", src: "Roosevelt, An Autobiography (1913)", cat: "discipline" },
  { t: "No longer talk at all about the kind of man that a good man ought to be, but be such.", by: "Marcus Aurelius", src: "Meditations 10.16, Long translation", cat: "discipline" },
  { t: "In the morning when thou risest unwillingly, let this thought be present: I am rising to the work of a human being.", by: "Marcus Aurelius", src: "Meditations 5.1, Long translation", cat: "discipline" },

  // ---- philosophy ----
  { t: "If thou art pained by any external thing, it is not this thing that disturbs thee, but thy own judgement about it. And it is in thy power to wipe out this judgement now.", by: "Marcus Aurelius", src: "Meditations 8.47, Long translation", cat: "philosophy" },
  { t: "If a thing is difficult to be accomplished by thyself, do not think that it is impossible for man: but if anything is possible for man and conformable to his nature, think that this can be attained by thyself too.", by: "Marcus Aurelius", src: "Meditations 6.19, Long translation", cat: "philosophy" },
  { t: "Of things some are in our power, and others are not.", by: "Epictetus", src: "Enchiridion 1, Long translation", cat: "philosophy" },
  { t: "It is difficulties which show what men are.", by: "Epictetus", src: "Discourses 1.24, Long translation", cat: "philosophy" },
  { t: "We suffer more often in imagination than in reality.", by: "Seneca", src: "Letters to Lucilius 13, Gummere translation", cat: "philosophy" },
  { t: "Fire tests gold; misfortune tests brave men.", by: "Seneca", src: "On Providence 5.10 (ignis aurum probat, miseria fortes viros)", cat: "philosophy" },
  { t: "When a man does not know what harbour he is making for, no wind is the right wind.", by: "Seneca", src: "Letters to Lucilius 71, Gummere translation", cat: "philosophy" },
  { t: "It is not that we have a short time to live, but that we waste a lot of it.", by: "Seneca", src: "On the Shortness of Life 1", cat: "philosophy" },
  { t: "Nothing, Lucilius, is ours, except time.", by: "Seneca", src: "Letters to Lucilius 1, Gummere translation", cat: "philosophy" },
  { t: "Character is destiny.", by: "Heraclitus", src: "Fragment 119", cat: "philosophy" },
  { t: "Become such as you are, having learned what that is.", by: "Pindar", src: "Pythian Ode 2", cat: "philosophy" },
  { t: "He who has a why to live for can bear almost any how.", by: "Friedrich Nietzsche", src: "Twilight of the Idols, Maxims 12, as Viktor Frankl renders it", cat: "philosophy" },
  { t: "Out of life's school of war: what does not destroy me makes me stronger.", by: "Friedrich Nietzsche", src: "Twilight of the Idols, Maxims 8", cat: "philosophy" },
  { t: "Everything can be taken from a man but one thing: the last of the human freedoms—to choose one's attitude in any given set of circumstances, to choose one's own way.", by: "Viktor Frankl", src: "Man's Search for Meaning (1946)", cat: "philosophy" },

  // ---- endurance and survival ----
  { t: "By endurance we conquer.", by: "Ernest Shackleton's family motto", src: "Fortitudine vincimus", cat: "endurance" },
  { t: "Had we lived, I should have had a tale to tell of the hardihood, endurance, and courage of my companions which would have stirred the heart of every Englishman.", by: "Robert Falcon Scott", src: "Message to the Public, March 1912", cat: "endurance" },
  { t: "I am just going outside and may be some time.", by: "Lawrence Oates", src: "as recorded in Scott's journal, March 1912", cat: "endurance" },
  { t: "Because it's there.", by: "George Mallory, asked why he wanted to climb Everest", src: "New York Times, 18 March 1923", cat: "endurance" },
  { t: "It is not the mountain we conquer, but ourselves.", by: "Edmund Hillary", src: "", cat: "endurance", att: true },
  { t: "If there is no struggle, there is no progress.", by: "Frederick Douglass", src: "West India Emancipation speech, 3 August 1857", cat: "endurance" },
  { t: "You must never confuse faith that you will prevail in the end—which you can never afford to lose—with the discipline to confront the most brutal facts of your current reality, whatever they might be.", by: "James Stockdale, prisoner of war for seven and a half years", src: "quoted in Jim Collins, Good to Great (2001)", cat: "endurance" },
  { t: "To strive, to seek, to find, and not to yield.", by: "Alfred, Lord Tennyson", src: "Ulysses (1842)", cat: "endurance" },
  { t: "Under the bludgeonings of chance my head is bloody, but unbowed.", by: "William Ernest Henley", src: "Invictus (1875)", cat: "endurance" },
  { t: "If you can fill the unforgiving minute with sixty seconds' worth of distance run, yours is the Earth and everything that's in it.", by: "Rudyard Kipling", src: "If— (1910)", cat: "endurance" },
  { t: "Improvise, adapt, overcome.", by: "An unofficial motto of the US Marine Corps", src: "", cat: "endurance" },

  // ---- self-reliance ----
  { t: "Trust thyself: every heart vibrates to that iron string.", by: "Ralph Waldo Emerson", src: "Self-Reliance (1841)", cat: "self" },
  { t: "Nothing can bring you peace but yourself.", by: "Ralph Waldo Emerson", src: "Self-Reliance (1841)", cat: "self" },
  { t: "Insist on yourself; never imitate.", by: "Ralph Waldo Emerson", src: "Self-Reliance (1841)", cat: "self" },
  { t: "I went to the woods because I wished to live deliberately, to front only the essential facts of life.", by: "Henry David Thoreau", src: "Walden (1854)", cat: "self" },
  { t: "I am the master of my fate, I am the captain of my soul.", by: "William Ernest Henley", src: "Invictus (1875)", cat: "self" },
  { t: "The credit belongs to the man who is actually in the arena, whose face is marred by dust and sweat and blood; who strives valiantly.", by: "Theodore Roosevelt", src: "Citizenship in a Republic, Paris, 23 April 1910", cat: "self" },

  // ---- the body ----
  { t: "It is a disgrace to grow old through sheer carelessness before seeing what manner of man you may become by developing your bodily strength and beauty to their highest limit.", by: "Socrates", src: "Xenophon, Memorabilia 3.12, Marchant translation", cat: "body" },
  { t: "A sound mind in a sound body.", by: "Juvenal", src: "Satires 10.356 (mens sana in corpore sano)", cat: "body" },
  { t: "A strong body makes the mind strong.", by: "Thomas Jefferson", src: "letter to Peter Carr, 19 August 1785", cat: "body" },
  { t: "Physical fitness is not only one of the most important keys to a healthy body, it is the basis of dynamic and creative intellectual activity.", by: "John F. Kennedy", src: "The Soft American, Sports Illustrated, 26 December 1960", cat: "body" },
];

/* A few quotes for a day, the same all day and different from one day to the next: the
   coach is offered these and may use one if it fits, never one it was not given. */
export function quotesFor(day, n = 3) {
  const d = Math.floor(Date.parse(day) / 86400000) || 0;
  const step = 7;                                    // coprime with the list's length below
  const len = QUOTES.length, out = [];
  for (let i = 0; out.length < Math.min(n, len); i++) {
    const q = QUOTES[((d * n + i) * step) % len];
    if (!out.includes(q)) out.push(q);
    if (i > len * 2) break;
  }
  return out;
}
