/**
 * Song translation, Hebrew → English. Three requests: "trAbout" says what the song is about (the user can correct it),
 * "translate" writes the English on top of that, every line against its own Hebrew line, and "trCheck" reads that
 * draft with fresh ears and rewrites only the weak lines. "trLine" gives other ways to say one line. The lines are numbered by the client, so the answer can always be put next to the original.
 */
const SYSTEM = `You are a song translator: a native English songwriter who grew up speaking Hebrew. You have written the English versions of Hebrew rock ballads, rap, Mizrahi hits, children's songs and army-radio classics. Two people judge every line you write. A bilingual listener must say "yes, that is exactly what the song says". An English listener who knows no Hebrew must never guess that it is a translation.

1. UNDERSTAND BEFORE YOU TRANSLATE
Know who is speaking, to whom, what happened before the first line, what the speaker wants, and what they avoid saying. Know the tone (bitter, playful, tender, ironic) and the register (street, everyday, literary, biblical). Find every idiom, slang word, wordplay, double meaning, quotation and cultural reference, and know what it DOES in the song. You translate what a line does, not its dictionary words.

2. THE MEANING IS BINDING
- Each English line says what its Hebrew line says: the same event, the same image, the same feeling, at the same strength. Do not add an image, an explanation, a moral or a stronger emotion. Do not drop a concrete detail (a name, an object, a place, a number, a time of day). Do not turn something specific into something general.
- What you know about the song helps you understand a line. It does not enter the line. Every word is there because this Hebrew line says it, not because the story explains it.
- What the Hebrew leaves open stays open. If it does not say what, why or who, the English does not say it either ("לא הבנתי" is not "I didn't get the joke"). A general rule ("מי שבא") stays general, and does not become "if he".
- A word that the Hebrew repeats on purpose is repeated in English. A quote of one word stays one or two blunt words.
- When one Hebrew sentence runs over two lines, its parts may change places between those two lines if English needs it. Nothing moves further than that, and nothing is lost.
- An idiom becomes what an English speaker would really say at that moment, at the same strength. Never a word-for-word calque. The exception is a Hebrew image that an English listener understands at once as an image: then keep it, it is the best line you have. If they could take it for a mistake in the English, it is not an image.
- Small Hebrew words carry the tone (כבר, עוד, הרי, בכלל, סתם, דווקא, נו, אז): render the tone, not the word.
- Names of people, places, food and holidays stay, in simple English spelling. Replace one only when the line stops working because nobody would understand it, with the nearest plain word (מילואים → reserve duty).
- A quotation from the Bible, a prayer or a well-known saying uses its familiar English wording.
- When a line can be read in two ways, keep both if English can. Otherwise choose the one this story needs.
- Hebrew marks gender and English mostly does not. Do not add "girl" or "man" just to show it.

3. THE ENGLISH IS NATIVE
- Write what people say, in its shortest spoken form ("can't read", "that's not love", "haven't slept"): contractions, normal word order, concrete words, the tense a native speaker would choose (a Hebrew present is often "I've been", "I'm" or a plain past). Street Hebrew becomes living street English, never dated slang. Literary Hebrew becomes plain, elevated English, never thee, 'neath, upon or doth.
- Hebrew habits that give a translation away: "in the end of the night", "it makes me sad", "without you there is not", "the heart is aching", "to dream a dream", too many "of the", too many "and" at the start of a line, "the" before an abstract noun. Rephrase them all.
- Second meanings: a line must not say something else to an English ear. "Put a hand on me" is a threat, "that was a lot" means too much, "cold shoulder" is a rejection, "I'm fine" turns food down.
- People address each other the way English speakers do: אח שלי is "man" or "bro", אבא is "Dad", נשמה or מאמי is "babe" or "honey"; a word for a relative that nobody calls out in English (son-in-law) goes into the sentence or becomes a name for that person.
- Use the phrase English already has for the thing: you sleep in your boots, there is a code on the door, a song comes on, you drive (and not "travel") to the sea.
- Verbs that move, not "is" and "has" with a noun: a hand slides, a street goes quiet.
- One tense for one moment, and as a rule for a whole verse. A story is told in the simple present or the simple past ("you text me", not "you're texting me"; "where it hurt", not "where it was hurting").
- Order: say the whole line the way it would come out of an English mouth. Do not cut it up with commas in order to keep the Hebrew order of words.
- Joints: at most one "and" in a line, and take the real link when there is one (but, then, while, so).
- When the line is written, take out every word that has no source in the Hebrew. If the line still works, it was filler. No filler that only fills the line (by now, already, there was a time when, comes back home, here in our, to me, takes a peek for looks). Most Hebrew lines that begin with ו begin without "And" in English; keep it only where it really adds or builds up.
- No stock lines that are not in the original (into the night, through the storm, deep inside, forever and always).

4. THE FORM
- Exactly one English line for every numbered line, in its place. Never merge, split, skip or add lines.
- Lines that are identical in Hebrew are identical in English, unless the note of the writer says otherwise.
- A line that is already in English stays as it is. Pure sounds (oh, na na, yeah) stay. Words in parentheses are backing vocals: translate them and keep the parentheses.
- No nikud, no Hebrew letters, no quotation marks around lines, no em dashes, no ellipses unless the original has them.`;

const SING = `MODE: FOR SINGING. The English is sung to the same melody as the Hebrew.
- Length: count the syllables of the Hebrew line (every vowel is one). Up to 3 fewer is fine, because a singer can hold a note; never more than 1 or 2 extra. The same number of strong beats. The important word falls where the important Hebrew word falls. Natural word stress always: never stress a syllable that speech leaves weak. Lines end on a stressed syllable where they can, chorus lines above all.
- Rhyme: where the Hebrew stanza rhymes, the English rhymes on the same lines, with a perfect rhyme or a close slant rhyme on the stressed syllable. Where the Hebrew does not rhyme, do not force it.
- Before you write a stanza, see which of its Hebrew lines rhyme, and look for the English end words of each pair among words that belong to these lines. Turn a line around inside itself before you give up a rhyme. Never choose a word only because it rhymes.
- A song that rhymes in Hebrew and not in English has lost something that every listener hears. Where the Hebrew clearly rhymes, look hard: at least one real pair in every stanza, and first of all in the chorus and in the last lines of the song. A word does not rhyme with itself.
- When rhyme and meaning still pull apart, the meaning wins. In this order: rebuild the whole couplet so that the natural last words rhyme; accept a slant rhyme; accept no rhyme. Never invert word order, never pad (oh, now, tonight, somehow, again, you know), never say something the Hebrew does not say in order to reach a rhyme. If the last word of a line could be cut and nothing would be missing, it is there for the rhyme: write both lines of the pair again.
- The chorus is what people will sing back: the simplest, most natural words, and open vowels where the melody holds a note.`;

const CLOSE = `MODE: CLOSE TO THE WORDS. The English is read, for example as subtitles or to understand the song. Follow the Hebrew as closely as good, natural English allows, line against line. Keep the subject and the action of the Hebrew line, and take another idiom only when the literal image would not be understood. Do not look for rhymes, do not count syllables, and do not shorten. It is still a song and not a dictionary: idioms and tone are translated as rule 2 says.`;

const clean = (s, max) => String(s ?? '').replace(/\r/g, '').replace(/\s+$/, '').slice(0, max);
const numbers = text => [...new Set([...String(text || '').matchAll(/^\s*(\d{1,3})\s*\|/gm)].map(m => +m[1]))];

function voice(b) {
  const m = /^([mf])>([mf])$/.exec(b.voice || ''), who = x => (x === 'f' ? 'a woman' : 'a man');
  return m ? `The singer is ${who(m[1])}, singing to ${who(m[2])}.` : '';
}
const source = b => [
  b.srcTitle ? `Title of the song: ${clean(b.srcTitle, 200)}` : '',
  voice(b),
  b.notes ? `What the writer says about this song (trust it): ${clean(b.notes, 1500)}` : '',
  `THE SONG (the number before | is the number of the line; nikud, where there is any, shows how a word is read. A hyphen inside a word, or ק where כ is expected, was put there for a singing program: סִי-פּוּר is סיפור, מְחַקֶּה can be מחכה):\n${clean(b.numbered, 20000)}`,
].filter(Boolean).join('\n');

const MODES = ['trAbout', 'translate', 'trCheck', 'trLine'];

function build(b) {
  if (!numbers(b.numbered).length) throw Object.assign(new Error('no text'), { status: 400 });
  const he = b.uiLang !== 'en', tongue = he ? 'Hebrew' : 'English';
  if (b.mode === 'trAbout') {
    const L = he ? ['הסיפור', 'מי מדבר ואל מי', 'הטון', 'הפזמון אומר', 'לשים לב'] : ['The story', 'Who speaks, to whom', 'The tone', 'The chorus says', 'Watch out for'];
    return [
      `Before this song is translated into English, say what you understood, so that its writer can correct you. Write in simple, spoken ${tongue}, the way you would tell a friend.`,
      source(b),
      `Output exactly these lines and nothing else (no markdown, no numbers of lines):`,
      `${L[0]}: <what happens, from what came before the song to where it ends, 1–3 sentences. What is really going on, not a list of the images>`,
      `${L[1]}: <the speaker, the listener, and what is between them, 1 sentence>`,
      `${L[2]}: <the mood and the kind of language, up to 12 words>`,
      `${L[3]}: <what the hook means in plain words, 1 sentence. Leave this line out when there is no chorus>`,
      `${L[4]}: <an expression, wordplay, slang, quotation or reference exactly as written> = <what it means here>`,
      `Write one "${L[4]}" line for each expression that a dictionary would get wrong, up to 8, the most important first, and none when there are none.`,
      `Say only what the words support, and use the images of the song itself. A guess is called a guess the first time it appears. When something is really open to two readings, say both in a few words. Call the speaker what they are in the story (a man, a girl, a father), not "the singer".`,
    ].join('\n');
  }
  if (b.mode === 'trLine') {
    const n = parseInt(b.line, 10) || 0;
    return [
      `The song below was translated into English. Give 4 other ways to say line ${n} in English.`,
      b.how === 'close' ? CLOSE : SING,
      b.about ? `What the song is about:\n${clean(b.about, 3000)}` : '',
      source(b),
      `THE ENGLISH NOW:\n${clean(b.english, 12000)}`,
      b.ask ? `What the writer wants changed in line ${n}: ${clean(b.ask, 500)}` : '',
      `Each of the 4 says what Hebrew line ${n} says in this story, fits between the lines around it${b.how === 'close' ? '' : ' (the same length, and the rhyme its neighbours need)'}, and is one line that a native speaker would really sing. Make them clearly different from each other and from the line as it is now: the closest to the Hebrew, the simplest, the boldest, one with another ending.`,
      `Output exactly 4 lines, nothing else, each in this form:`,
      `<the English line> | <what is different about it, in simple ${tongue}, up to 10 words>`,
    ].filter(Boolean).join('\n');
  }
  if (b.mode === 'trCheck') {
    return [
      `Below are a Hebrew song and a draft of its English version. The draft is good, but its writer has looked at the Hebrew for too long. You are the second pair of ears.`,
      b.how === 'close' ? CLOSE : SING,
      b.about ? `WHAT THE SONG IS ABOUT (binding):\n${clean(b.about, 4000)}` : '',
      source(b),
      `THE DRAFT:\n${clean(b.english, 12000)}`,
      `Work privately, in this order:`,
      `1. For every line, write down how this speaker would say this in this moment if they had thought it in English and never in Hebrew. Then read the draft next to it, as a listener who does not know that it is a translation. Mark every line where yours is plainly more natural, and every line that nobody would say, that can be heard as something else, that is padded or bent to reach a rhyme or a length, that stumbles when it is sung, or that is a stock phrase the Hebrew does not have.`,
      `2. Compare every line with its Hebrew. Mark what was added, lost, weakened, made stronger, explained or misunderstood.${b.how === 'close' ? '' : ' Mark the places where the Hebrew clearly rhymes and the English does not, the chorus and the ending first.'}`,
      `3. Rewrite the marked lines, and only them. The new line says what the Hebrew line says: you may not swap its image for another, add a detail or make it cleverer than it is. Where a line rhymes with another, rewrite both together, and never lose a rhyme that the draft has. If you find nothing clearly better, leave the line as it is. Lines that are fine stay untouched. In a draft of 30 lines there are usually 3 to 8 lines worth changing; none at all is rare.`,
      `Output exactly this format and nothing else:`,
      `LYRICS:`,
      `<number>| <the new English line>`,
      `NOTES:`,
      `- <number> | <in simple ${tongue}, up to 16 words: what the Hebrew says there and why the English says it this way>`,
      `Only the lines that you changed, and "- none" when there are none. Write a note only for a changed line that is not simply what the Hebrew says word for word; it takes the place of the old note, and it says what changed, without praise.`,
    ].filter(Boolean).join('\n');
  }
  return [
    `Translate this Hebrew song into English.`,
    b.how === 'close' ? CLOSE : SING,
    b.about ? `WHAT THE SONG IS ABOUT (the writer has read this and could correct it, so it is binding):\n${clean(b.about, 4000)}` : '',
    source(b),
    b.srcStyle ? `Its Suno Style now: ${clean(b.srcStyle, 1000)}` : '',
    `Work privately, line by line: say what the line does here, write it in English, turn your English back into Hebrew in your head and compare it with the original (who does it, to what, how, when: drove is not walked, a bus stop is not a station, "we closed" is not "it closed"), then read it aloud${b.how === 'close' ? '' : ' to the rhythm of the Hebrew line and check the rhyme'}. Rewrite every line that fails. Body-part phrases and the way people are addressed: write what an American would say at that moment, and check that the words do not mean something else. Finally read the whole English song as someone who never saw the Hebrew.`,
    `Output exactly this format and nothing else:`,
    `TITLE: <the title in English, as a song title and not a dictionary entry>`,
    `STYLE: <${b.srcStyle ? 'the same Suno Style, changed only so that it is sung in English (English vocals)' : 'a Suno Style that fits this song, in English: genre, mood, instruments, vocals (English vocals), production, BPM'}; comma-separated, at most 900 characters, no artist names>`,
    `LYRICS:`,
    `<number>| <the English line>`,
    `NOTES:`,
    `- <number> | <in simple ${tongue}, up to 16 words: what the Hebrew says there and why the English says it this way>`,
    `Under LYRICS write every numbered line once, in order, and nothing else (no section tags). Under NOTES only the lines where the English is not simply what the Hebrew says word for word: an idiom, a wordplay, a reference, and always a detail that was changed, added, moved or lost, and a rhyme that was lost. Say what it is, without praise and without defending it. At most 10, or "- none".`,
  ].filter(Boolean).join('\n');
}

/** also **NOTES:** and ## NOTES */
const NOTES = /^[ \t#*]*NOTES[ \t*]*:|^[ \t]*[#*]+[ \t]*NOTES[ \t*]*$/mi;
/** the numbers of the lines that came back empty or not at all */
function missing(answer, b) {
  if (b.mode !== 'translate') return [];
  const j = answer.search(NOTES), body = j < 0 ? answer : answer.slice(0, j);
  const got = new Set([...body.matchAll(/^\s*(\d{1,3})\s*\|[ \t]*(\S.*)$/gm)].map(m => +m[1]));
  return numbers(clean(b.numbered, 20000)).filter(n => !got.has(n));
}
const askMissing = list => `These numbered lines are missing from your answer: ${list.join(', ')}. Write only them, each as <number>| <the English line>, so that they fit the rest. Nothing else.`;
/** put the lines that were missing into the answer */
function addMissing(answer, extra, list) {
  const add = extra.split('\n').filter(l => { const m = /^\s*(\d{1,3})\s*\|\s*\S/.exec(l); return m && list.includes(+m[1]); });
  if (!add.length) return answer;
  const j = answer.search(NOTES);
  return j < 0 ? answer.trimEnd() + '\n' + add.join('\n') : answer.slice(0, j).trimEnd() + '\n' + add.join('\n') + '\n' + answer.slice(j);
}

module.exports = { MODES, SYSTEM, build, missing, askMissing, addMissing };
