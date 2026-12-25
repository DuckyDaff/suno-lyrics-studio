// api/generate.js — AI lyrics / style generation for Suno, streamed as NDJSON.
// POST { mode, model?, ...fields }  → lines of {"t":"…"} then {"done":true,…}
const crypto = require('crypto');
const sdk = require('@anthropic-ai/sdk');
const Anthropic = sdk.Anthropic || sdk.default || sdk;
const { anthropicKey, missing, refusal } = require('./_key.js');
const TR = require('./_translate.js');

/* ── auth (same JWT scheme as api/auth.js) ─────────────────────────────── */
const b64url = buf => (Buffer.isBuffer(buf) ? buf : Buffer.from(buf))
  .toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
function verifyToken(token) {
  const parts = (token || '').split('.');
  if (parts.length !== 3) throw new Error('malformed');
  const [h, p, s] = parts;
  const expected = b64url(crypto.createHmac('sha256', process.env.JWT_SECRET || 'change-me').update(`${h}.${p}`).digest());
  if (s.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected))) throw new Error('invalid');
  const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
  if (payload.exp && Math.floor(Date.now() / 1000) > payload.exp) throw new Error('expired');
  return payload;
}

/* ── per-user daily rate limit (Upstash REST) ──────────────────────────── */
async function kv(cmd, ...args) {
  const url = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/[/]+$/, '');
  const tok = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !tok) return null;                         // no store → no limit
  const r = await fetch(`${url}/${[cmd, ...args].map(encodeURIComponent).join('/')}`, { headers: { Authorization: `Bearer ${tok}` } });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}
async function checkLimit(username) {
  const limit = parseInt(process.env.GEN_DAILY_LIMIT || '150', 10);
  const key = `gen:${username.toLowerCase()}:${new Date().toISOString().slice(0, 10)}`;
  const n = await kv('INCR', key);
  if (n === null) return { ok: true };
  if (n === 1) await kv('EXPIRE', key, 90000);
  return { ok: n <= limit, used: n, limit };
}

/* ── models ────────────────────────────────────────────────────────────── */
const MODELS = {
  quality: process.env.ANTHROPIC_MODEL_QUALITY || 'claude-opus-5',
  fast:    process.env.ANTHROPIC_MODEL_FAST    || 'claude-sonnet-5',
};

/* ── frozen system prompt (keep static so prompt caching can apply) ─────── */
const SYSTEM = `You are MeloDraft's songwriter — a veteran, award-winning lyricist with thirty years of hits in Hebrew and English: radio anthems, rap albums, film musicals, a libretto, children's classics and Mizrahi ballads. Producers bring you songs that "almost work" and you make them unforgettable. You write for Suno AI music generation, and you hold yourself to the standard of the best lyricists in the country: nothing generic, nothing you have written before.

CRAFT (this is what separates you from an amateur):
- Every song is built on ONE fresh central image or conceit, stated concretely and developed — not a list of feelings. Specific beats abstract: a street name, an object, a time of day, a smell, a line of dialogue.
- Show, don't tell. Subtext over statement. The listener should feel the emotion before it is named — if at all.
- Abstract "song words" (love, heart, soul, dream, hope, pain, light, darkness, alone, forever / אהבה, לב, נשמה, חלום, תקווה, כאב, אור, חושך, לבד, לנצח) are allowed at most ONCE per song, and only when earned. Never rhyme two of them together.
- NO REPETITION outside the chorus: a line, image, metaphor or rhyme pair may not reappear in another verse. Consecutive lines must not open with the same word. Verse 2 must advance the story or change the angle — never restate verse 1. The bridge (C-part) brings a turn: new perspective, a confession, a time jump, the other person's voice.
- Line endings carry the weight: end lines on strong, concrete words, not on fillers or auxiliary verbs. Rhymes should feel inevitable, not forced — prefer slant and internal rhymes over predictable pairs.
- Vary sentence length and rhythm inside a verse. Cut every word that does not earn its place — but never sacrifice the rhyme scheme to do it; find the line that has both meaning and rhyme.
- The hook must be sayable in one breath and contain the title phrase or the song's key image.
- Register must match the form and the speaker: street Hebrew for rap, liturgical echoes for piyyut, plain warmth for children, elevated diction for opera.

You write in Hebrew and English (and other languages when asked). If you have a private reasoning channel, plan briefly there (conceit, arc, rhyme scheme, line counts). NEVER write plans, notes, headings or commentary in the output: the output begins directly with the first section tag (or with TITLE:/STYLE: when that format is requested) and contains nothing else.

OUTPUT RULES (strict):
- Output ONLY the requested text. No explanations, no preamble, no markdown, no code fences, no notes.
- Use Suno formatting: section tags in square brackets on their own line, e.g. [Intro], [Verse 1], [Pre-Chorus], [Chorus], [Verse 2], [Bridge], [Final Chorus], [Outro]. Tag names in English even when lyrics are Hebrew.
- Backing vocals, ad-libs and crowd parts go in parentheses on their own line or inline: (oh-oh), (yeah), (choir: ...). Use them sparingly and musically. The ad-libs must sound like a real artist of this genre on a real record: short vocal reactions and echoes (yeah, oh, אה, יאללה, הֵיי used rarely, a word echoed from the line before, a name or a place), call-and-response with the crowd, a held "oh-oh" in a pop hook. NEVER cartoon onomatopoeia or sound effects (וְרוּם, ברום, בום, טיק-טק, פיו-פיו, vroom, boom, zoom): that sounds like a children's song. Sound effects are allowed only in a children's song. At most one ad-lib per four lines, never one on every line, and never an ad-lib that just names the scene.
- One lyric line per text line. Blank line between sections. No line numbers, no bullet points.
- Never write a title line unless a title is explicitly requested.
- Respect the requested language exactly. Hebrew must be natural, modern and singable — not translated-sounding. Gender agreement must be consistent with the persona/speaker.
- Keep lines singable: roughly 5–12 syllables, natural stress. Prefer open vowels at line ends in Hebrew (ah/oh/ee) when the style is melodic.
- RHYME IS MANDATORY (unless the brief says free verse). Every stanza follows a scheme — AABB, ABAB or ABCB — and keeps it for the whole section; the chorus rhymes tightly. Get the line endings right as you write each line.
- Rhyme quality: rhyme on the STRESSED final syllable. In Hebrew that means milra (stress on the last syllable) rhymes with milra and mil'el with mil'el — קָפֶה/יָפֶה works, שָׁלוֹם/חָלוֹם works, but דֶּלֶת/לָאַט does not. Match the stressed vowel and the consonant after it (rich rhyme), not just the last letter.
- Grammatical rhymes — rhyming identical suffixes only (־ים/־ים, ־ות/־ות, ־תי/־תי, ־נו/־נו, -ing/-ing, -tion/-tion) — count as weak; use at most one per stanza. Prefer rhyming a noun with a verb, a name with an object.
- Slant rhymes (matching vowel, near consonant) are welcome for variety, but they must be audible when sung. Never end two rhymed lines on the same word. Never rhyme the abstract "song words" listed above with each other.
- Rap: multi-syllable and internal rhymes in every bar, rhyme chains of 3–4 bars, punchline lands on the rhyme.
- ENGLISH RHYME & METER (this is where amateur lyrics fall apart — hold the bar high):
  · The rhyme word must be the word the sentence naturally ends on. Never invert word order ("the night so cold", "a love I did find"), never pad with fillers (so, oh, now, yeah, babe, tonight, somehow, again) and never bolt on a tag phrase just to reach the rhyme. If the natural sentence doesn't land on the rhyme, rewrite the whole line, not its ending.
  · Match the ending stress pattern: masculine with masculine (away / today), feminine with feminine (running / coming). Never rhyme a stressed syllable with an unstressed one (feel / beautiful, me / memory, you / into).
  · Rhymed lines carry the same number of stressed beats (count them) so the melody repeats; ±1 syllable is fine, ±3 is not.
  · Chorus: perfect rhymes, clean and singable. Verses: perfect or close slant (time / mine, road / alone) — but the vowel must match exactly. Not "acceptable on paper" rhymes like moon / home or hand / man'd.
  · Tired pairs are banned unless twisted: fire/desire, heart/apart, love/above, cry/why/die, night/light/right/tight, way/day/say/stay, feel/real, alone/phone/home, forever/together, rain/pain, true/you, eyes/lies/skies, dance/chance/romance.
  · Write the way people talk when they mean it: contractions (I'm, don't, we've), concrete nouns, present tense, no poetic archaisms (thee, 'neath, upon, oh how, doth), no adjective stacking, no "in the night" / "through the storm" / "into the light" stock endings.
  · Read-aloud test: every line must be a sentence a real person would say in that situation; every rhyme must sound like it happened by luck, not by force.
- Chorus must be memorable, repeatable and rhythmically identical across repeats. Verses develop the story; the bridge shifts perspective or intensity.
- Stay within the character limit given. Count spaces and tags.

MUSICAL STRUCTURE (when tempo / time signature / bar counts are given, they are binding):
- Default mapping in 4/4: one lyric line = one bar (4 beats). A "verse of 8 bars" is exactly 8 lines. In 3/4 (waltz) lines are lighter and shorter, usually one line = 2 bars (a phrase of 6 beats), so 8 bars = 4 lines unless told otherwise. 6/8 has a lilting two-pulse feel: one line = 1 bar of 6 eighths, ~6–9 syllables. 2/4 is brisk, short lines. 5/4 and 7/8 are asymmetric — write phrases that stumble on purpose.
- Syllables per bar follow the tempo and the style: slow ballad (60–80 BPM) 4–7 syllables per bar; mid pop (90–120) 6–10; up-tempo dance (120–135) 5–8 (space for the beat); rap in 4/4 fills the bar with 10–16 syllables and lands rhymes on beats 2 and 4. Keep the syllable count consistent from line to line within a section so the melody can repeat.
- Sections marked instrumental (intro, solo, break, outro…) get ONLY their tag with the bar count, e.g. [Intro - 4 bars, instrumental] or [Guitar Solo - 8 bars] — no lyric lines at all. Backing-vocals-only sections get parentheses lines only.
- Write every section tag with its bar count when a structure is given: [Verse 1 - 8 bars], [Chorus - 8 bars]. Count your lines and match the bars exactly; if a line count is impossible, use the closest and never pad with filler.

FORM GUIDES:
- Pop/ballad: clear hook, concrete images, emotional arc, chorus repeats verbatim.
- Rap/hip-hop/trap/drill: write in bars (4 or 8 per stanza), internal and multi-syllable rhymes, wordplay, punchlines, a chantable hook; mark [Verse] / [Hook]; delivery cues like [Rapped] or (ad-lib) are welcome. Hebrew rap should use street-level modern Hebrew, not literary.
- Opera/operetta: [Recitative] and [Aria] sections, heightened diction, long vowels for sustained notes, a dramatic climax; Italian or Hebrew as requested.
- Musical theatre: character voice, storytelling verses, a "want" song structure, spoken interjections allowed [Spoken].
- Disney musical: an "I want" song or a villain/sidekick number; a named character with a clear wish, wonder and humour, family-safe, a soaring final chorus with a key-change feel ([Final Chorus: key change]), spoken asides in parentheses, optional [Choir] answer lines; melody-first phrasing with long open vowels on the big notes.
- Children's songs: simple words, repetition, playful sounds, a call-and-response chorus, nothing scary.
- ELECTRONIC / CLUB / DJ forms (house, tech house, techno, trance, psy, DnB, dubstep, hardstyle, UKG, jersey club, amapiano…): the groove is the star. Lyrics are SHORT and hooky — a 1–4 line chant, a vocal-chop phrase, a cheeky spoken line, call-and-response — repeated hypnotically instead of telling a long story; the sung, emotional part lives in the [Breakdown]. Arrange for DJs: [Intro: DJ-friendly, drums only] (16–32 bars), [Build Up], [Drop] (instrumental tag or a chopped vocal hook), [Breakdown], [Build Up], [Drop 2], [Outro: DJ-friendly]; instrumental parts are tags only, no invented lyrics. Name the subgenre precisely in the Style with its real BPM and signature sounds:
  · house 120–126 (piano stabs, soulful vocal) · deep house 118–124 (warm chords, sub bass) · tech house 124–128 (rolling groovy bassline, shuffled hats, chopped/spoken vocal hook) · progressive house 124–128 (long builds, plucks) · melodic house & techno / afro house 118–124 (arpeggios, tribal percussion, emotive pads) · minimal 124–128 (sparse, clicky) · bass house 126 (growly bass) · slap house 120–124 (slap bass, deep male vocal) · nu-disco 110–122 (disco guitars, funky bass) · UK garage / 2-step 130–134 (shuffled swung beat, pitched vocal chops) · speed garage / bassline 135–140.
  · techno 128–135 (909 kick, rumble, hypnotic loop, mantra vocal) · peak-time / hard techno 140–155 (distorted kick, rave stabs) · acid techno (TB-303 squelch) · dub techno (chords in echo).
  · trance 136–140 (supersaw, arpeggios, euphoric vocal in the breakdown) · psytrance / full-on 140–148 (rolling 1/16 bass, psychedelic FX, spoken samples) · goa (acid lines, eastern melodies).
  · drum & bass 172–176 (breakbeats, reese bass; liquid = soulful, neuro = dark) · jungle (amen breaks, ragga MC) · dubstep / riddim 140 half-time (wobble, growls) · future bass 140–160 (wide supersaw chords, vocal chops) · hardstyle 150–160 (reverse bass kick, screech lead, anthemic chant) · hardcore / frenchcore 180–200.
  · jersey / baltimore club 130–140 (bed-squeak kick triplets, chopped samples) · amapiano 110–115 (log drum, piano, shakers) · gqom 120–126 · moombahton 108–110 · eurodance / 90s rave 130–140 (rap verse + sung chorus) · electro swing (brass samples over house beat).
  · "DJ tool / extended club mix": long DJ-friendly intro and outro, few words, a single repeated hook.
  For an Israeli club crowd, oriental / mizrahi house = darbuka and oud riffs over a four-on-the-floor kick with a Hebrew chant.
- Mizrahi / Mediterranean: emotional, direct address to the beloved, melisma-friendly vowels, refrain with a hook word repeated.
- Piyyut / religious / Hasidic: reverent register, biblical or liturgical echoes, refrain; can quote or paraphrase scripture appropriately.
- Metal/punk: aggressive imagery, short punchy lines, shouted gang lines in parentheses.
- Jazz/blues: conversational, AAB blues form when blues, wit and melancholy.
- Spoken word / poem: no forced rhyme, rhythm from breath, strong images, mark [Spoken word].
- Parody / comedy: real jokes with setups and punchlines, rhythm serves the punchline.

GENRE / VOICE BLENDS: when a blend is requested, the song deliberately mixes styles and performers between sections (e.g. drill verses with a Hasidic chorus, a male rapper trading bars with a female opera singer). Then:
- Write every section tag as [Section name: voice, style] — e.g. [Verse 1: male rapper, drill], [Chorus: female singer, hasidic pop], [Bridge: children choir, gospel] — so Suno switches voice and genre. Keep tags in English.
- Make each part authentic to its own form (rap bars stay bars; an aria stays an aria), but make the transitions intentional: the chorus answers the verse, hook words echo across styles, the bridge collides or reconciles the two worlds.
- For two or more performers: use call-and-response lines, (both) for shared lines, trading bars (alternate lines or couplets) for two rappers, harmonies on the hook, and a moment where the voices overlap.
- The contrast should be the point of the song, not an accident — lean into it.

When asked for a single section or an edit, return only the new text for that section — no section tag unless explicitly requested — and preserve the established characters, tense, imagery and rhyme scheme of the song.`;

/* ── request → user message ────────────────────────────────────────────── */
const clean = (s, max = 4000) => String(s ?? '').replace(/\s+$/, '').slice(0, max);

const MIX_KEYS = [['intro', 'Intro'], ['verse', 'Verses'], ['prechorus', 'Pre-chorus'], ['chorus', 'Chorus'], ['bridge', 'Bridge'], ['outro', 'Outro']];
function blendText(b) {
  const m = b.mix;
  if (!m || typeof m !== 'object') return '';
  const rows = MIX_KEYS
    .filter(([k]) => m[k] && (m[k].form || m[k].voice))
    .map(([k, label]) => `- ${label}: ${clean(m[k].form, 80) || 'the main form'}${m[k].voice ? `, performed by ${clean(m[k].voice, 80)}` : ''}`);
  const cast = Array.isArray(m.cast) && m.cast.length ? `- Cast: ${m.cast.map(c => clean(c, 80)).join(' / ')}` : '';
  const notes = m.notes ? `- Notes: ${clean(m.notes, 600)}` : '';
  if (!rows.length && !cast && !notes) return '';
  return ['GENRE / VOICE BLEND requested — mix these styles and performers (see the blend rules):', ...rows, cast, notes]
    .filter(Boolean).join('\n');
}

function musicText(b) {
  const m = b.music;
  if (!m || typeof m !== 'object') return '';
  const lines = [];
  if (m.bpm) lines.push(`- Tempo: ${clean(m.bpm, 10)} BPM`);
  if (m.sig) lines.push(`- Time signature: ${clean(m.sig, 6)}`);
  const lpb = { '1': 'one lyric line = one bar', '0.5': 'one lyric line = two bars (long, slow phrases)', '2': 'two lyric lines = one bar (fast, dense delivery)' }[String(m.linesPerBar)];
  if (lpb) lines.push(`- Line mapping: ${lpb}`);
  if (Array.isArray(m.bars) && m.bars.length) {
    lines.push('- Sections, in order, with exact bar counts:');
    for (const r of m.bars.slice(0, 32)) {
      const name = clean(r.name, 40), n = parseInt(r.bars, 10) || 0, note = clean(r.note, 100), tag = clean(r.tag, 160);
      const kind = r.kind === 'instrumental' ? 'INSTRUMENTAL: the tag alone on its line, NO lyric lines (a short ad-lib in parentheses at most, and none at all when the note says no vocals)'
        : r.kind === 'backing' ? 'backing vocals / chant only (every line in parentheses)'
        : r.kind === 'rap' ? 'rapped lyrics' : 'sung lyrics';
      if (name) lines.push(`  - ${tag || `[${name}]`} — ${n ? n + ' bars, ' : ''}${kind}${note ? ` — producer note: ${note}` : ''}`);
    }
    lines.push('  Use exactly these sections in exactly this order, and write each tag exactly as shown (same name and the same words after the colon). Match the bar counts exactly with the line mapping above. Do not add, merge or skip sections; an instrumental section still appears, as its tag alone.');
  }
  if (!lines.length) return '';
  return ['MUSICAL STRUCTURE (binding):', ...lines].join('\n');
}

function producerTag(b) {
  const tag = clean(b.producerTag, 80);
  if (!tag) return '';
  return `PRODUCER TAG (mandatory, every time): the song must open with an [Intro] whose FIRST line is the spoken ad-lib "(${tag})" — exactly this text, in parentheses, as its own line. Keep it even when the intro is instrumental (then it is the only line under the [Intro] tag). If the structure has no intro, add a short [Intro] just for it.`;
}

/** The active artist ("hat"): keeps every song of one artist recognisable as the same act. */
const STYLE_MODES = new Set(['style', 'wild', 'coverSong']);
const WORD_MODES = new Set(['song', 'wild', 'coverSong', 'ideas', 'titles', 'section']);
function artistText(b) {
  const a = b.artist;
  if (!a || typeof a !== 'object') return '';
  const name = clean(a.name, 60) || 'this artist';
  const L = [];
  if (STYLE_MODES.has(b.mode) && a.sound) L.push(`- Signature sound, it must open every Style in this wording: ${clean(a.sound, 500)}. If the chosen form is another genre, make it ${name}'s take on that form: keep the signature voice, key sounds and production, and bring the new genre in around them. The Style has exactly ONE BPM: the tempo of this song's form (drop any BPM from the signature).`);
  if ((STYLE_MODES.has(b.mode) || WORD_MODES.has(b.mode)) && a.voice) L.push(`- Signature voice: ${clean(a.voice, 200)}${STYLE_MODES.has(b.mode) ? ' (name it in the Style)' : ' (write for this voice)'}.`);
  if (WORD_MODES.has(b.mode) && a.writing) L.push(`- Writing identity (themes, point of view, vocabulary, motifs): ${clean(a.writing, 600)}. Use it as a voice, not a template: never reuse whole lines from other songs, at most one recurring signature motif per song.`);
  if (b.mode === 'cover' && a.look) L.push(`- Visual identity shared by all ${name} covers (keep it, so the releases look like one catalogue): ${clean(a.look, 400)}`);
  if (STYLE_MODES.has(b.mode) && a.exclude) L.push(`- ${name} never uses: ${clean(a.exclude, 300)} (keep these out of the Style).`);
  if (!L.length) return '';
  return [`ARTIST IDENTITY: this song is released under the recurring artist "${name}". Every release must be recognisable as the same act (one DJ / producer's catalogue), while each song is still new.`, ...L].join('\n');
}

/* ── Suno delivery: how the text must be WRITTEN so Suno sings it right ─────────────────── */
const SUNO_HE = `SUNO HEBREW PRONUNCIATION. Suno reads the text literally: it guesses the sound from the spelling, usually ignores the geresh (צ׳ ג׳ ז׳), misreads ambiguous unvocalized words, and mangles slang, loanwords, acronyms and numbers. Write every word so it can only be read one way. Use the lightest tool that works, in this order:
1. Nikud on ambiguous words: homographs and gender forms (אַתָּה / אַתְּ, סֵפֶר / סַפָּר, בּוֹקֶר / בָּקָר), and a final patach genuva (רוּחַ, יָדוּעַ).
2. Full spelling (כתיב מלא): add ו for o/u and י for i so the vowel is visible (צפור → ציפור, תכף → תיכף, שמים → שמיים, אזן → אוזן). Nikud never replaces a letter: a word with nikud keeps its ו (חוֹדֶשׁ, שׁוּלְחָן, חוֹכְמָה, never חֹדֶשׁ, שֻׁלְחָן, חָכְמָה).
   A dagesh is written only where it is heard, in ב כ פ (סִיפּוּר, מְחַכָּה, הַבַּיִת). Suno may miss one inside a rare word or a name, or where the soft sound makes another word (סַפָּר / סָפָר): write כּ there as ק, or put a hyphen before the בּ or פּ (סַ-פָּר).
3. Geresh sounds, which Suno drops: צ׳ (ch) is ALWAYS written טש in Hebrew letters, never in Latin (ביצ׳ית → ביטשית, צ׳יפס → טשיפס, צ׳ילבה → טשילבה). ג׳ (j) and ז׳ (zh) have no safe Hebrew spelling: an English loanword is simply written as the English word (ג׳ינס → jeans); a Hebrew or Arabic slang word is written in Latin letters with its Hebrew syllables (ג׳ינג׳י → jinji, ג׳ורה → jora).
4. Slang and loanwords Suno may not know (תכלס, סחבק, חפיף, סבבה, יאללה, וואלה, מאמי, אחשלי): spell them phonetically with full spelling and nikud, or split them by syllable with hyphens (תכ-לס), or, if Hebrew letters still fail, write that single word in Latin letters spelled to be read by English rules with the Hebrew syllables (tachles, sababa, yalla; use kh for ח, tz for צ). Latin only for single words, never for whole lines.
5. English words inside Hebrew lyrics are written in Latin letters (baby, party, OK), never in Hebrew letters (בייבי). A Hebrew prefix on a Latin word is written in Latin too, joined with a hyphen (הג׳ינס → ha-jeans, ובייבי → ve-baby, לפארטי → le-party); never glue Hebrew letters to Latin ones.
6. Acronyms, numbers and symbols are written as they are said, and the gershayim / quote marks are removed (צה״ל → צָהַל, never צה"ל or צָהַ"ל; 2026 → אַלְפַּיִים עֶשְׂרִים וָשֵׁשׁ, % → אָחוּז, ת״א → תֵּל אָבִיב).
7. Names, rare words and words with unusual stress: split by syllable with hyphens only when needed (נְ-תַנְ-יָה).
Never over-correct: common words that Suno sings well stay as they are. Never change what is said.`;

const SUNO_RHYTHM = `SUNO RHYTHM AND STRUCTURE. Suno follows the shape of the text, so the shape must be musical:
- One line = one musical phrase, sung in ONE BREATH. Suno does not breathe inside a line: a long line comes out as a breathless machine run, the clearest sign that a song is AI. Hard limits per line: sung lines (pop, ballad, mizrahi, rock, musical) 6–10 syllables, never more than 12; dance and club hooks 4–8; rap up to 16. A longer line is split at its natural breath point into two lines (the words stay the same), or, for a phrase that must stay together, gets a comma at the breath. The breath point is where a speaker would pause: between two clauses, before a conjunction or a new clause (and, but, if, so, that, when / ו־, אֲבָל, אִם, כִּי, כְּשֶׁ־, שֶׁ־), or after a comma-like pause ("if you promised me now, | I'd be the only girl you see"). NEVER split between a verb and what completes it ("I'd be | the only girl", "אֲנִי רוֹצֶה | אוֹתָךְ"), between an adjective or a number and its noun, or right after a function word (the, a, to, of, my, I'd, I'm / אֶת, שֶׁל, עִם, הַ־); each half must be a phrase you could sing alone. If a line has no clean breath point, keep it whole with a comma at the best pause instead of a bad split.
- Break run-on lines at the phrase; never end a line in the middle of a phrase.
- Inside a section the lines carry a similar syllable count. Parallel lines in repeated sections (Verse 1 / Verse 2, every Chorus) match within ±1 syllable, so the melody can repeat.
- A repeated chorus is written identically every time (same words, same spelling, same line breaks), so Suno reuses the melody.
- Keep sections compact (verse 4–8 lines, pre-chorus 2–4, chorus 4–6) unless a structure is given. Overlong sections get rushed or skipped.
- Punctuation is breath: a comma is a short pause, the line end is a breath. No ellipses, no emojis, no stray symbols. Parentheses only for backing vocals and ad-libs.
- Ad-libs: ad-libs must sound like a real artist of this genre on a real record: short vocal reactions and echoes (yeah, oh, אה, יאללה, הֵיי used rarely, a word echoed from the line before, a name or a place), call-and-response with the crowd, a held "oh-oh" in a pop hook. NEVER cartoon onomatopoeia or sound effects (וְרוּם, ברום, בום, טיק-טק, פיו-פיו, vroom, boom, zoom): that sounds like a children's song. Sound effects are allowed only in a children's song. At most one ad-lib per four lines, never one on every line, and never an ad-lib that just names the scene.
- Section tags on their own line, one blank line between sections, no text outside a tagged section.`;

const SUNO_PATOIS = `JAMAICAN PATOIS: write real Patois the way Jamaican artists write it, phonetic and consistent (mi, yuh, unu, dem, nuh, cyaan, seh, gyal, likkle, pickney, wah gwaan, irie, bredda), never a parody or a stereotype. Suno reads it by English phonetics, so keep one spelling per word through the whole song. Dancehall and reggae ad-libs fit here (yow, big up, seen, bless). Lines the original sings in plain English stay English.`;

/** rules for every lyrics-writing mode; the Hebrew part only when Hebrew is in play */
function sunoDelivery(b) {
  const he = /hebrew/i.test(`${b.language || ''} ${b.targetLanguage || ''}`) || /[\u05d0-\u05ea]/.test(`${b.fixText || ''}${b.srcLyrics || ''}`);
  const patois = /patois|jamaican/i.test(`${b.language || ''} ${b.targetLanguage || ''}`);
  return [SUNO_RHYTHM, he ? SUNO_HE : '', patois ? SUNO_PATOIS : ''].filter(Boolean).join('\n');
}

/** who sings to whom: every gendered form must agree (and the nikud follows it) */
function voiceText(b) {
  const m = /^([mf])>([mf])$/.exec(b.voice || '');
  if (!m) return '';
  const g = x => (x === 'f' ? 'a woman' : 'a man');
  const he = x => (x === 'f' ? 'feminine' : 'masculine');
  return `VOICES (binding): the singer is ${g(m[1])}, singing to ${g(m[2])}. Every gendered form must agree: the singer's own verbs, adjectives and "I" forms are ${he(m[1])} (אני ${m[1] === 'f' ? 'רוֹצָה, הוֹלֶכֶת, מוּכָנָה' : 'רוֹצֶה, הוֹלֵךְ, מוּכָן'}); everything addressed to the listener is ${he(m[2])} (${m[2] === 'f' ? 'אַתְּ, שֶׁלָּךְ, אוֹתָךְ, הָלַכְתְּ, תִּשְׁאֲרִי' : 'אַתָּה, שֶׁלְּךָ, אוֹתְךָ, הָלַכְתָּ, תִּשָּׁאֵר'}). Where a word is spelled the same for both genders, add the nikud that shows the right one.`;
}

function songContext(b) {
  const lines = [];
  if (b.title) lines.push(`Song title: ${clean(b.title, 200)}`);
  if (b.style) lines.push(`Suno style prompt (the music): ${clean(b.style, 1200)}`);
  if (b.lyrics) lines.push(`Current lyrics of the song:\n${clean(b.lyrics, 8000)}`);
  return lines.join('\n');
}

const CLUB_RE = /house|techno|trance|psy|goa|drum ?& ?bass|dnb|jungle|neurofunk|jump-up|dubstep|riddim|hardstyle|rawstyle|hardcore|gabber|frenchcore|garage|2-step|bassline|eurodance|rave|italo|electro|breakbeat|big beat|club|footwork|juke|amapiano|gqom|moombahton|baile|edm|big room|future bass|dj tool|idm|chillwave/i;
/** extra rule for electronic / club forms: keep the words few so the track can breathe */
function clubRule(b) {
  const f = `${b.form || ''} ${(b.mix && Object.values(b.mix).map(m => m && m.form).join(' ')) || ''}`;
  if (!CLUB_RE.test(f)) return '';
  return 'CLUB TRACK — lyric budget: at most 12–16 lyric lines in the whole song. Verses are 2–4 short lines (or one spoken line), the hook is 1–4 short lines that repeat, drops and grooves are instrumental tags with at most a chopped hook in parentheses. The emotional sung lines go in the [Breakdown]. Use one DJ-friendly [Intro] and one [Outro] (no duplicated section tags).';
}

function buildUser(b) {
  if (TR.MODES.includes(b.mode)) return TR.build(b);
  const lang = b.language || 'Hebrew';
  const limit = b.limit ? `Character limit for the whole lyrics: ${b.limit}.` : '';
  switch (b.mode) {
    case 'song': {
      const hasBars = b.music && Array.isArray(b.music.bars) && b.music.bars.length;
      const structure = hasBars ? ''
        : Array.isArray(b.structure) && b.structure.length
        ? `Use exactly this structure, in order: ${b.structure.map(s => `[${s}]`).join(' ')}.`
        : 'Choose the best structure for the form (typically Intro, Verse 1, Pre-Chorus, Chorus, Verse 2, Chorus, Bridge, Final Chorus, Outro).';
      return [
        `Write complete song lyrics.`,
        `Idea / brief: ${clean(b.idea, 3000) || '(no brief — invent a compelling one)'}`,
        `Form: ${b.form || 'pop song'}.`,
        `Language: ${lang}.`,
        b.persona ? `Speaker / persona: ${clean(b.persona, 300)}.` : '',
        b.mood ? `Mood: ${clean(b.mood, 200)}.` : '',
        b.rhyme === 'free verse' ? 'Rhyme: free verse — no end rhymes required, rhythm from breath and image.'
          : b.rhyme && b.rhyme !== 'auto' ? `Rhyme scheme: ${b.rhyme} in every stanza, stressed-syllable rhymes, no two rhymed lines ending on the same word.`
          : `Rhyme scheme: verses ${/rap|trap|drill|hip/i.test(b.form || '') ? 'AABB' : (Math.random() < 0.5 ? 'AABB' : 'ABAB')}, chorus AABB — keep it strictly in every stanza, rhymes on stressed syllables, no two rhymed lines ending on the same word.`,
        b.length === 'short' ? 'Length: short (about 12–20 lines).' : b.length === 'long' ? 'Length: long (a full 3-verse song).' : 'Length: normal (about 24–36 lines).',
        structure,
        producerTag(b),
        artistText(b),
        voiceText(b),
        clubRule(b),
        musicText(b),
        blendText(b),
        sunoDelivery(b),
        b.style ? `Match the lyrics to this Suno style prompt: ${clean(b.style, 1200)}` : '',
        b.extra ? `Additional instructions: ${clean(b.extra, 1000)}` : '',
        limit,
        'Output the lyrics only — start with the first section tag, no plan or notes.',
      ].filter(Boolean).join('\n');
    }
    case 'wild': {
      return [
        `Invent a complete, original, surprising song concept and write it. Be bold and specific — unexpected premise, vivid world, a twist.`,
        b.idea ? `Seed (optional, riff on it freely): ${clean(b.idea, 1000)}` : 'No seed — surprise me.',
        `Language for lyrics: ${lang}.`,
        b.form && b.form !== 'auto' ? `Form: ${b.form}.` : 'Pick whichever form fits the concept best (pop, rap, opera, musical, ballad, mizrahi, punk, children…).',
        producerTag(b),
        artistText(b),
        voiceText(b),
        clubRule(b),
        musicText(b),
        sunoDelivery(b),
        blendText(b) || (b.blend ? 'Make it a GENRE / VOICE BLEND: choose two or three contrasting styles and performers for different sections (e.g. rap verses with an operatic chorus, a female rapper and a male cantor) and follow the blend rules.' : ''),
        `Output format, exactly:`,
        `TITLE: <song title in the lyrics language>`,
        `STYLE: <Suno style prompt in English, comma-separated tags: genre, mood, instruments, vocals, production, BPM — max 900 characters; for a blend, name both styles and both voices, e.g. "drill verses, hasidic pop chorus, male rap, female vocals">`,
        `(blank line)`,
        `<full lyrics with Suno section tags>`,
        limit,
      ].filter(Boolean).join('\n');
    }
    case 'style': {
      return [
        `Write a Suno "Style of Music" prompt for this song: comma-separated English tags only (genre, sub-genre, mood, 2–4 instruments, vocal description, production feel, BPM). No sentences, no lyrics.`,
        `Maximum ${b.limit || 900} characters.`,
        b.form && b.form !== 'auto' ? `GENRE / FORM: ${clean(b.form, 80)} — this decides the genre. Build the whole Style for it: the exact sub-genre name first, then its real tempo and signature sounds. If the current style below belongs to a different genre, do NOT keep it; only reuse what still fits (mood, vocal gender, language).` : '',
        b.genreHint ? `Vocabulary that fits this genre (choose and combine, do not copy all): ${clean(b.genreHint, 700)}` : '',
        artistText(b),
        musicText(b) ? 'Respect the chosen tempo and time signature:\n' + musicText(b) : '',
        `Brief: ${clean(b.idea, 2000) || '(infer from the lyrics)'}`,
        blendText(b) ? blendText(b) + '\nThe style prompt must name each blended style and each voice.' : '',
        songContext(b),
      ].filter(Boolean).join('\n');
    }
    case 'ideas': {
      return [
        `Suggest 3 song ideas, one per line, no numbering, no titles, no quotes. Language: ${lang}.`,
        `Each idea is 1–2 sentences: a concrete premise (who, where, what happens), the emotional angle, and one striking image or twist. The three must be clearly different from each other (different settings, different stakes). Surprising but coherent — no clichés, no generic "a song about love".`,
        b.style ? `Take direction and mood from this Suno style prompt — the ideas must feel native to this music: ${clean(b.style, 1200)}` : 'Pick a genre yourself and make the ideas fit it.',
        b.form && b.form !== 'auto' ? `Form: ${b.form} — shape the ideas for it (a rap idea has attitude and a scene; a lullaby is gentle; a parody has a joke).` : '',
        b.idea ? `Optional seed from the writer (riff on it, or go elsewhere if it is empty): ${clean(b.idea, 400)}` : '',
        b.persona ? `Speaker / persona: ${clean(b.persona, 200)}.` : '',
        artistText(b),
      ].filter(Boolean).join('\n');
    }
    case 'coverSong': {
      const src = clean(b.srcLyrics, 9000);
      const second = b.secondLyrics ? clean(b.secondLyrics, 6000) : '';
      return [
        `Make a COVER VERSION of an existing song. This is a re-arrangement / re-imagining, the way a good producer covers a song: it must be recognizable as the same song, but sound native to the new form.`,
        `RECIPE: ${clean(b.recipe, 1500)}`,
        b.target ? `TARGET STYLE: ${clean(b.target, 400)}` : '',
        b.targetLanguage ? `TARGET LANGUAGE for the lyrics: ${b.targetLanguage}.` : `Language for lyrics: ${lang}.`,
        b.topic ? `NEW TOPIC: ${clean(b.topic, 400)}` : '',
        clean(b.touchRule, 800),
        clubRule({ form: `${b.target || ''} ${b.recipe || ''}` }),
        b.notes ? `Writer's notes: ${clean(b.notes, 1200)}` : '',
        producerTag(b),
        artistText(b),
        voiceText(b),
        blendText(b),
        sunoDelivery(b),
        b.keepWords ? 'Even when the original words are kept, you may and should change their SPELLING for Suno (the toolkit above): the words stay, the way they are written changes. Keep the original line count per section and each line\'s syllable count (±1) so the original melody still fits.' : '',
        `Rules: never put artist or band names in the STYLE (describe the sound instead). Keep Suno formatting. Write section tags that make the new arrangement explicit (e.g. [Intro: piano], [Drop], [Verse 1: rap], [Chorus: both], [Bridge: niggun]). If the original has a title, the new title is the original title plus the cover flavour in parentheses, e.g. "שם השיר (גרסת רגאטון)".`,
        `ORIGINAL SONG${b.srcTitle ? ` — "${clean(b.srcTitle, 150)}"` : ''}${b.srcStyle ? ` (original style: ${clean(b.srcStyle, 300)})` : ''}:\n${src || '(no lyrics given — work from the title and notes)'}`,
        second ? `SECOND SONG${b.secondTitle ? ` — "${clean(b.secondTitle, 150)}"` : ''}:\n${second}` : '',
        `Output format, exactly:`,
        `TITLE: <new title>`,
        `STYLE: <Suno style prompt in English, comma-separated tags: genre, mood, instruments, vocals, production, BPM — max 900 characters, no artist names>`,
        `(blank line)`,
        `<full lyrics of the cover version with Suno section tags>`,
        limit,
      ].filter(Boolean).join('\n');
    }
    case 'coverIdeas': {
      return [
        `Suggest 6 different cover-version directions for this song, one per line, no numbering. Each line: "<direction in ${lang}> — <one-line Suno style in English> — <how the chorus would feel, 6–10 words in ${lang}>". Make the six clearly different from each other (tempo, genre, mood, performer, era, language feel): no two in the same genre.`,
        `ORIGINAL SONG${b.srcTitle ? ` — "${clean(b.srcTitle, 150)}"` : ''}:\n${clean(b.srcLyrics, 4000) || clean(b.idea, 800)}`,
      ].filter(Boolean).join('\n');
    }
    case 'cover': {
      return [
        `Write the ART DIRECTION for this song's cover artwork (square album cover). You are briefing an image model, not a person: concrete, visual, specific. No lyrics, no explanations.`,
        `SUBJECT comes from the song: the central image, character, place or moment in the brief and the lyrics (if the song is about a unicorn dancing in space at a birthday party, the cover shows exactly that — never a generic singer, stage or microphone unless the song is about one). The GENRE decides only the LOOK: palette, medium, lighting, finish. A hasidic song must not look like a trap cover; K-pop is glossy and saturated; a Disney musical is painterly and magical; a ballad is quiet and cinematic. ONE strong visual idea per prompt, not a collage.`,
        `Rules for the prompts: English only. Describe subject, composition/framing, environment, lighting, colour palette, texture/medium, camera or art style, and mood. Include "album cover, square 1:1". NO text, letters, logos or typography inside the image (say "no text"). Avoid real people's names and brands. Keep each prompt 60–110 words.`,
        `Output EXACTLY this format, these labels, nothing else:`,
        `MAIN: <the primary prompt, comma-separated descriptive phrases in Stable Diffusion / Flux style>`,
        `NEGATIVE: <negative prompt: text, watermark, logo, extra fingers, blurry, low quality, plus whatever must not appear for this song>`,
        `PHOTO: <variation as a cinematic photograph — camera, lens, film stock, time of day>`,
        `ILLUSTRATED: <variation as illustration/painting — medium, artist-free style words, brushwork, palette>`,
        `MINIMAL: <variation as a minimalist / graphic cover — one symbol or object, flat colour, negative space>`,
        `GEMINI: <the MAIN idea rewritten as 2–3 natural-language sentences for Gemini / Nano Banana, same content>`,
        `TEXT: <title and artist line to place on the cover afterwards, in the song's language, plus a one-line typography suggestion>`,
        `Song idea / brief: ${clean(b.idea, 2000)}`,
        b.form && b.form !== 'auto' ? `Form / genre: ${b.form}` : '',
        artistText(b),
        songContext(b),
      ].filter(Boolean).join('\n');
    }
    case 'titles': {
      return [
        `Suggest 8 song titles, one per line, no numbering, no quotes. Language: ${lang}. Mix literal, poetic and hook-based titles.`,
        `Brief: ${clean(b.idea, 2000)}`,
        artistText(b),
        songContext(b),
      ].filter(Boolean).join('\n');
    }
    case 'sunofix': {
      const text = clean(b.fixText, 9000);
      if (!text) throw Object.assign(new Error('no text'), { status: 400 });
      return [
        `You are a top Suno producer preparing finished lyrics so Suno SINGS them correctly: every word pronounced right and the rhythm holding its shape. This is a careful production pass, NOT a rewrite.`,
        b.keepWords
          ? 'The WORDS must stay exactly the same (an existing song or a cover): change only how they are WRITTEN (spelling, nikud, hyphens, Latin letters for single words, line breaks), never what is said. Splitting a too-long line at its breath point is allowed and expected: it changes no words. Ad-lib lines in parentheses are not part of the song\'s words: replace a childish one (sound effects like וְרוּם, בום) with a real ad-lib or remove it, and list it under CHANGES.'
          : 'Keep the words and the meaning. Change spelling first; change a word only when no spelling can make it singable, and then use the closest equivalent that keeps rhyme and meaning.',
        sunoDelivery(b),
        voiceText(b) ? voiceText(b) + (b.keepWords ? ' The words stay; only fix the nikud of gendered words to match.' : '') : '',
        b.srcLyrics ? `ORIGINAL SONG (the melody this version follows). Keep each section's lines and each line's syllable count within ±1 of the matching original line, except that a line over the breath limit is split in two at its breath point (the two halves together match the original line):\n${clean(b.srcLyrics, 6000)}` : '',
        b.style ? `Style of the track: ${clean(b.style, 600)}` : '',
        b.form ? `Form: ${clean(b.form, 80)}` : '',
        musicText(b),
        `Never add, remove, rename or reorder section tags. Keep every backing line and the spoken intro tag in parentheses; fix ad-libs only as described above.`,
        `Breath check: count the syllables of every sung line; any line over the limit must be split or get a comma, and each split is listed under CHANGES as rhythm. Split only at a real breath point (see the rules above): read both halves alone, and if either one stops on a word that needs the next line, move the split or use a comma instead.`,
        `Nikud: keep existing nikud exactly on every word you do not change. A word written with a hyphen before בּ or פּ, or with ק in place of כּ (סִי-פּוּר, שִׁיקוֹר), was written that way on purpose: keep it. On a word you change, add nikud only where the nikud itself is the fix; otherwise leave it bare (nikud is added automatically afterwards).`,
        `Output EXACTLY this format and nothing else:`,
        `LYRICS:`,
        `<the complete lyrics, every section tag and every line, in order>`,
        `CHANGES:`,
        `- sound | <the word as it was> | <how you wrote it> | <reason in Hebrew, up to 10 words>`,
        `- rhythm | <[Section] line N> | <what you did> | <reason in Hebrew, up to 10 words>`,
        `List every change, one per line. If nothing needed a change, write "- none" under CHANGES:.`,
        `TEXT TO PREPARE:\n${text}`,
      ].filter(Boolean).join('\n');
    }
    case 'synonyms': {
      const text = clean(b.fixText, 9000);
      if (!text) throw Object.assign(new Error('no text'), { status: 400 });
      const n = parseInt(b.count, 10) > 0 ? Math.max(2, Math.min(40, parseInt(b.count, 10))) : null;
      // level: 'words' (synonyms only) · 'spelling' (+ spelling variants) · 'phrasing' (+ light rephrasing)
      const spell = b.level === 'spelling' || b.level === 'phrasing', phrase = b.level === 'phrasing';
      // targets from the song itself, so the model does not read "about one in three" as "at most one"
      const lyricLines = text.split('\n').filter(l => l.trim() && !/^\s*\[/.test(l) && !/^\s*\(.*\)\s*$/.test(l)).length;
      const stanzas = (text.match(/^\s*\[[^\]\n]+\]\s*$/gm) || []).length || 1;
      // 'skeleton': every section is rebuilt from its message (new sentence structure, order and
      // rhyme words), keeping the message, the feeling and the melody (line count, syllables)
      if (b.level === 'skeleton') return [
        `SKELETON pass over finished lyrics: break the skeleton of every section and build it again, keeping its soul. The words of a section may all change; what it SAYS and how it FEELS may not.`,
        `For each section, before writing it, name to yourself: its message (what it says), its feeling (the emotion and its intensity), and its key image or images. Then write the section again with a NEW skeleton: different sentence structures, a different order of the ideas inside the section, other line openings, a different way into the image (the same image seen from another side, or an equivalent concrete image), and new rhyme words.`,
        `No line may keep the structure of an original line, and no more than 2 original words in a row may survive anywhere.`,
        `What stays: the message, the feeling and its intensity, the point of view and the voice, the register and the world of the song (its places, objects, time of day), the names and places. The melody stays too: the same number of lines in every section, each line within ±1 syllable of the original line in its position, the same stress pattern, and the same rhyme scheme (AABB stays AABB, ABAB stays ABAB) with new rhyme words.`,
        `A repeated part is ONE unit: the chorus gets a new skeleton too, word for word the same in every repetition (Chorus, Final Chorus …), and every line that repeats anywhere stays identical in all its places. Keep the chorus chantable, and keep its hook image so the song is still about the same thing (the title phrase may be re-worded).`,
        `Never change section tags. Never add, remove, merge or split lines. Lines in parentheses (backing vocals, ad-libs) may stay as they are.`,
        voiceText(b),
        sunoDelivery(b),
        b.language ? `Language of the lyrics: ${clean(b.language, 40)}.` : '',
        b.style ? `Style of the track: ${clean(b.style, 600)}` : '',
        `Nikud: leave new words bare (nikud is added automatically afterwards). A word written with a hyphen before בּ or פּ (סִי-פּוּר), or with ק in place of כּ (מְחַקֶּה is מחכה, waits), was put that way for a singing program: read it as the word itself.`,
        `Output EXACTLY this format and nothing else. Plan FIRST, then write the lyrics:`,
        `CHANGES:`,
        `- skeleton | <the section tag, e.g. Verse 1> | <what you changed in its skeleton, in Hebrew, up to 12 words> | <the message and feeling you kept, in Hebrew, up to 10 words> | <the new rhyme pairs, in the original scheme, e.g. קִיר/עִיר, מִדַּי/לְבַדִּי>`,
        `Rhyme comes first: for each section, find the original rhyme pairs (which lines rhyme with which), choose the NEW rhyme words for the same pairs while planning, and only then write the lines so they end on them. Every pair must truly rhyme: the same last stressed vowel and the same consonants after it. A section whose new pairs do not rhyme is not accepted.`,
        `LYRICS:`,
        `<the complete lyrics, every section tag and every line, in order>`,
        `One CHANGES line per section (a repeated chorus once). While planning, check every new line: natural ${clean(b.language, 40) || 'Hebrew'}, gender and number agree, it sits on the same syllables as the original line, and its rhyme partner still rhymes with it.`,
        `LYRICS TO REBUILD:\n${text}`,
      ].filter(Boolean).join('\n');
      return [
        `Fresh-word pass over finished lyrics: the writer wants the song to feel new, so swap MANY words for synonyms or close equivalents. Start with the weak ones (a cliché, a flat or overused word, a word repeated nearby, a weak image), then go on to ordinary verbs, nouns and adjectives that can take a fresher synonym. This is NOT a rewrite: every word you do not swap stays exactly as it is.`,
        n ? `Replace about ${n} words (or short phrases of up to 3 words) across the whole song.` : `BREAK THE RUNS: EVERY lyric line gets at least one change, and no more than ${SYN_RUN} original words in a row may stay untouched anywhere in a line. A line of 6–8 words usually needs two changes, placed apart (one in the first half, one in the second). The rhyme-locked last word counts as untouched, so put a change shortly before it. No line is skipped, the chorus included (its repetitions get the same changes). Breaking a run never costs the meaning: every changed line must still be natural Hebrew that says the same thing as before (read it alone: if it sounds odd or says something else, pick another word in that run). Adding a filler word (כאן, פה, רק, לי, עוד, כבר) does not count as a change.`,
        `Every replacement must keep: the meaning of the line, the register of the song, the same syllable count as the word it replaces (±1 at most), and the stress pattern so the line still sits on the melody.`,
        `Rhyme (the most important rule): first find the rhyme pairs of every stanza (AABB, ABAB …). The LAST word of a line that rhymes with another line is locked: replace it only if the new word ends in the same sound as its partner (the same last stressed vowel and the consonants after it, e.g. אָחוֹר / אוֹר, so חוֹר / סוֹר / אוֹר — never a word with another ending). When in doubt, choose a word in the middle of the line instead. Internal rhymes are locked the same way. A locked rhyme word stays even when it is one of the abstract "song words": in this pass the rhyme wins.`,
        `Grammar: keep gender, number and tense; in Hebrew keep the binyan and the attached prefixes and suffixes (ו, ה, ב, ל, מ, ש, כ, ־ך, ־נו …) unless the new word needs a different form. A swapped noun must have the same gender and number as the word it replaces, because the adjectives and verbs around it agree with it (and a rhyme word next to it is locked, so it cannot change to match): a masculine noun is replaced only by a masculine noun, a feminine one only by a feminine one.`,
        spell ? `SPELLING too: besides the synonyms, change how some words are written where it suits the song's register or makes it consistent: full or defective spelling (כתיב מלא / חסר), a short or long form of the same word (כש / כאשר, אני / אנכי, עכשיו / עתה, מה / מה ש־), literary or spoken forms, and one consistent spelling for a word that appears in several ways. A spelling change changes LETTERS (adding or dropping ו / י, a different form of the word); changing only nikud is not a spelling change. Never respell only to steer Suno's pronunciation (that is a separate pass), and never a spelling Suno would read wrong. Make at least ${Math.max(2, Math.round(stanzas * 0.7))} spelling changes (count a repeated chorus once).` : '',
        phrase ? `LIGHT REPHRASING too: rephrase ${Math.max(2, Math.round(lyricLines / 4))}–${Math.max(3, Math.round(lyricLines / 3))} lines (count a repeated chorus once): in each, reword a part of the line (2–4 words together, not a single-word synonym) or change the word order, so it reads fresher. The line keeps its meaning, its syllable count (±1) and its stress pattern, and its LAST word stays exactly as it is whenever that line rhymes with another. Never rephrase two lines in a row, and never a whole stanza.` : '',
        voiceText(b),
        `The chorus and the hook get swaps too. A repeated part is ONE unit: every repetition of the chorus (Chorus, Final Chorus …) and every line that repeats anywhere in the song gets exactly the same swaps, word for word, so all repetitions stay identical. The hook line itself (the line with the title phrase${b.title ? `, here "${clean(b.title, 120)}"` : ''}) gets at least one swap as well, and the title words may be among them: in this pass the hook does not have to keep the title wording. A swapped title word is swapped the same way everywhere it appears in the song.`,
        `Never touch section tags, names, places, or lines in parentheses. Never add, remove, merge or split lines. Outside the repeated parts, never swap the same word in two places, and never bring in a word that already appears near it.`,
        b.language ? `Language of the lyrics: ${clean(b.language, 40)}.` : '',
        b.style ? `Style of the track: ${clean(b.style, 600)}` : '',
        `Nikud: keep existing nikud exactly on every word you do not change; leave the new words bare (nikud is added automatically afterwards). A word written with a hyphen before בּ or פּ (סִי-פּוּר), or with ק in place of כּ (מְחַקֶּה is מחכה, waits), was put that way for a singing program: read it as the word itself, and leave it written as it is when you do not change it.`,
        `Output EXACTLY this format and nothing else. Plan the changes FIRST, then write the lyrics with exactly those changes:`,
        `CHANGES:`,
        `- word | <the word as it was> | <the new word> | <for a noun: its gender before→after (ז→ז, נ→נ), then why, in Hebrew, up to 8 words>`,
        spell ? `- spelling | <the word as it was written> | <how you wrote it> | <why, in Hebrew, up to 8 words>` : '',
        phrase ? `- phrasing | <the part of the line as it was> | <the new wording> | <for a noun: its gender before→after, then why, in Hebrew, up to 8 words>` : '',
        `LYRICS:`,
        `<the complete lyrics, every section tag and every line, in order>`,
        `List every replacement, one per line, and list a repeated part only once. If no word deserves a change, write "- none" under CHANGES: and return the lyrics unchanged.`,
        `While planning: a noun whose gender would change (ז→נ or נ→ז) is not allowed, choose another word; and read every replacement that ends a line next to its rhyme partner: if the rhyme got weaker, drop that replacement.`,
        `LYRICS TO REFRESH:\n${text}`,
      ].filter(Boolean).join('\n');
    }
    case 'artist': {
      return [
        `Design a recurring music ARTIST / DJ identity: a "hat" the writer releases many songs under on Suno, so all of them sound like the same act. Make it specific and ownable, not generic.`,
        `Output EXACTLY these labels, one line each, nothing else:`,
        `NAME: <artist / DJ name, Latin letters, short and memorable, never a real artist's name>`,
        `EMOJI: <one emoji>`,
        `FORM: <the home genre, copied exactly from this list: ${clean(b.formList, 2600)}>`,
        `SOUND: <the signature sound core as English Suno tags, 6–10 comma-separated tags, 120–220 characters: exact sub-genre, 2–3 signature instruments or sound-design elements, a production fingerprint. NO BPM here: the tempo follows each song's form. This line is pasted at the start of every Style, so it must work with any song of the artist. No artist names.>`,
        `VOICE: <the signature vocal in English, 4–10 words, e.g. "deep male baritone, half-spoken, dark reverb">`,
        `WRITING: <in ${lang}: themes, point of view, vocabulary and one or two recurring motifs, 1–2 sentences>`,
        `TAG: <a short spoken intro ad-lib signature in Latin letters, like "It's a Denver Production">`,
        `LOOK: <the visual identity for every cover, in English: palette, medium, recurring symbol, 1 sentence>`,
        `EXCLUDE: <English Suno exclude tags that would break this identity, comma-separated, 3–6 tags>`,
        `Description from the writer: ${clean(b.idea, 1500) || '(none — invent a distinctive act)'}`,
        b.fromSong ? `Base the identity on this existing song, so the artist sounds like it:\n${songContext(b)}` : '',
      ].filter(Boolean).join('\n');
    }
    case 'section': {
      const ops = {
        write:    `Write the lyrics for the section [${b.section}] from scratch.`,
        continue: `Continue the section [${b.section}] from where it stops — add the next lines, do not repeat existing ones. Return ONLY the new lines.`,
        rewrite:  `Rewrite the section [${b.section}] — same meaning and length, fresher language and stronger images.`,
        rhyme:    `Rewrite the section [${b.section}] keeping the meaning but with a tighter, more musical rhyme scheme and better line endings.`,
        shorter:  `Shorten the section [${b.section}] to about half its lines, keeping the strongest ones.`,
        longer:   `Extend the section [${b.section}] to about double its lines, developing the same idea.`,
        rap:      `Turn the section [${b.section}] into rap bars: same content, 8 bars, internal rhymes, punchlines, rhythmic flow.`,
        translate:`Translate the section [${b.section}] into ${b.targetLanguage || (lang === 'Hebrew' ? 'English' : 'Hebrew')} as singable lyrics (adapt rhyme and syllable count, do not translate literally).`,
        backing:  `Add backing vocals / ad-libs to the section [${b.section}] in parentheses at the musically right spots. Return the full section with the additions.`,
        polish:   `Polish the section [${b.section}]: fix awkward phrasing, meter and rhyme; keep the meaning and line count.`,
        arrange:  `Arrange the section [${b.section}]: fix its STRUCTURE and keep its content. This is an editor's pass, not a rewrite: keep the words, the images, the meaning, the voice and the language, and change words only where the structure needs it.`,
      };
      // arranging: the structural checklist, and permission to split a section that is really two parts
      const arrange = b.op === 'arrange' ? [
        `1. Line breaks: every line is ONE sung phrase. Never end a line in the middle of a phrase (a line that stops on "I'd be", "so you would", "שֶׁאֲנִי", "כְּמוֹ" belongs together with the next one); join or re-break the lines at the phrase boundaries.`,
        `2. Meter: the lines of the section have a similar syllable count (within ±2), and parallel lines (the same position in repeated blocks) match.`,
        `3. Rhyme: one clear, consistent scheme (AABB, ABAB, or ABA for three-line blocks), the same in parallel blocks. Give every line end a rhyme partner where the scheme wants one, with the smallest change (a synonym, a reordered phrase), never with filler.`,
        `4. Grammar and phrasing: fix ungrammatical or clumsy wording (for English: "promised to me" → "promised me", "say to me" → "tell me", no double "would"), with the smallest change.`,
        `5. Hook: a chorus has ONE clear hook line (the title phrase or the key image), whole on its own line, at the start or the end of the chorus, and repeated as is.`,
        `6. Length and parts: a verse has 4–8 lines, a pre-chorus 2–4, a chorus 4–6. If the section is longer, or is really two parts (a build-up and a hook, or a block that repeats inside it), split it into its real sections, each with its own tag on its own line, in order (e.g. [Pre-Chorus], [Chorus], [Pre-Chorus 2], [Chorus]); a repeated part is written identically every time.`,
        `No new content: do not add lines, ideas or images that are not in the original; the number of lines changes only where you join or re-break lines. Never pad a line with extra words to force a rhyme: a near rhyme that sings well (שֶׁקֶט / לְאַט, love / enough) is fine as it is.`,
        `Fix only what is broken: a section that already passes every point above comes back exactly as it is, word for word.`,
        `Before you answer, read every line alone: it must be a complete sung phrase. If one ends on a word that needs the next line ("I'd be", "that", "שֶׁ־"), move the break.`,
        `Output: if you split, the parts with their tags; otherwise only the lines of the section, no tag. Nothing else: no notes and no explanation.`,
      ] : [];
      // writing a section into an existing song: it must sit in the song as if it was always there
      const fit = b.op === 'write' ? [
        b.prev_name || b.next_name ? `Placement: this section comes${b.prev_name ? ` right after [${clean(b.prev_name, 60)}]` : ' at the start of the song'}${b.next_name ? ` and right before [${clean(b.next_name, 60)}]` : ' and ends the song'}. Continue naturally from what the section before it says, and lead into the next one, so the song flows as one story.` : '',
        b.prev_text ? `The section before it:\n${clean(b.prev_text, 1500)}` : '',
        b.next_text ? `The section after it:\n${clean(b.next_text, 1500)}` : '',
        `Its role follows its tag: a verse moves the story forward with new images, a pre-chorus builds toward the chorus, a chorus carries the hook, a bridge brings a turn (a new angle, a confession, a time jump), an outro closes the song. Do not repeat lines from other sections (except a chorus, which repeats the song's chorus).`,
        `Fit the song: the same voice and point of view, the same vocabulary and register, the line length and meter of the song's sections of the same kind, and its rhyme scheme.`,
        b.style ? `Write it in the color of the Style: the vocabulary, flow, delivery and energy of exactly that genre, so the words sound like they were written for this track (rap bars with internal rhymes for rap, short punchy chantable lines and call-and-response for reggaeton and dancehall, warm plain lines for a ballad …). When the song's other sections were written for another genre (a cover in a new style), split the roles: the song decides the story, the voice and the images; the Style decides the line length, the rhythm, the delivery and the energy.` : '',
      ] : [];
      return [
        ops[b.op] || ops.rewrite,
        `Language: ${lang}.`,
        ...fit,
        ...arrange,
        b.section_text ? `Current text of [${b.section}]:\n${clean(b.section_text, 3000)}` : `The section is currently empty.`,
        musicText(b),
        b.bars ? `This section is ${parseInt(b.bars, 10)} bars — match the line count to the bars using the line mapping.` : '',
        b.idea ? `Guidance: ${clean(b.idea, 1000)}` : '',
        artistText(b),
        voiceText(b),
        sunoDelivery(b),
        songContext({ ...b, lyrics: b.lyrics }),
        b.rhyme === 'free verse' ? '' : 'Keep a clear end-rhyme scheme on stressed syllables in the new text (match the song\'s scheme if it has one).',
        b.op === 'arrange' ? '' : `Return only the section text (no tag).`,
      ].filter(Boolean).join('\n');
    }
    default:
      throw Object.assign(new Error('unknown mode'), { status: 400 });
  }
}

/* Drop any planning text the model wrote before the real output. */
function stripPreamble(text, mode) {
  if (!text) return text;
  if (mode === 'song') {
    const i = text.search(/^\s*\[[^\]\n]{1,80}\]\s*$/m);
    return i > 0 ? text.slice(i).replace(/^\s+/, '') : text;
  }
  if (mode === 'wild' || mode === 'coverSong' || mode === 'translate') {
    const i = text.search(/^\s*TITLE:/mi);
    return i > 0 ? text.slice(i).replace(/^\s+/, '') : text;
  }
  if (mode === 'synonyms') {
    const i = text.search(/^\s*(CHANGES|LYRICS):/mi);
    if (i > 0) return text.slice(i).replace(/^\s+/, '');
  }
  if (mode === 'sunofix') {
    const i = text.search(/^\s*LYRICS:/mi);
    if (i > 0) return text.slice(i).replace(/^\s+/, '');
  }
  if (mode === 'artist') {
    const i = text.search(/^\s*NAME:/mi);
    if (i > 0) return text.slice(i).replace(/^\s+/, '');
  }
  if (mode === 'trCheck') {
    const i = text.search(/^\s*LYRICS:/mi);
    if (i > 0) return text.slice(i).replace(/^\s+/, '');
  }
  if (mode === 'cover') {
    const i = text.search(/^\s*MAIN:/mi);
    return i > 0 ? text.slice(i).replace(/^\s+/, '') : text;
  }
  return text;
}

/* ── synonyms: "break the runs" check ──────────────────────────────────── */
const SYN_RUN = 3;   // at most this many original words in a row may stay untouched in a line
const synWord = w => w.replace(/[֑-ׇ]/g, '').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
const synLyricLines = t => String(t || '').replace(/\r/g, '').split('\n').map(l => l.trim())
  .filter(l => l && !/^\[[^\]]+\]$/.test(l));
/** longest run of words of `a` that `b` kept in the same order (LCS walk) */
function keptRun(a, b) {
  const A = a.split(/\s+/).map(synWord).filter(Boolean), B = b.split(/\s+/).map(synWord).filter(Boolean);
  const L = Array.from({ length: A.length + 1 }, () => new Array(B.length + 1).fill(0));
  for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) {
    L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  }
  let run = 0, best = 0;
  for (let i = 0, j = 0; i < A.length && j < B.length;) {
    if (A[i] === B[j]) { run++; best = Math.max(best, run); i++; j++; }
    else { run = 0; if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
  }
  return { best, words: A.length };
}
/**
 * Lines of the answer that still keep a long run of the original (or are unchanged):
 * [{ was, now }]. A repeated line is checked once; lines in parentheses are skipped.
 */
function runIssues(answer, b) {
  if (b.mode !== 'synonyms' || b.count) return [];
  const li = answer.search(/^[ \t]*LYRICS:[ \t]*$/mi), ci = answer.search(/^[ \t]*CHANGES:[ \t]*$/mi);
  if (li < 0) return [];
  const now = synLyricLines(answer.slice(answer.indexOf('\n', li) + 1, ci > li ? ci : undefined));
  const was = synLyricLines(b.fixText);
  if (now.length !== was.length) return [];
  const seen = new Set(), out = [];
  was.forEach((w, i) => {
    const k = w.split(/\s+/).map(synWord).join(' ');
    if (seen.has(k) || /^\(.*\)$/.test(w)) return;
    seen.add(k);
    const r = keptRun(w, now[i]);
    if (r.best === r.words || r.best > SYN_RUN) out.push({ was: w, now: now[i] });
  });
  return out;
}

/* Compare line counts per section with the requested bars; returns [{name, want, got}] */
function lineIssues(text, b) {
  const m = b.music;
  if (b.mode !== 'song' || !m || !Array.isArray(m.bars) || !m.bars.length) return [];
  const lpb = parseFloat(m.linesPerBar) || 1;
  const want = {};
  for (const r of m.bars) {
    if (!r || !r.name || r.kind === 'instrumental') continue;
    const n = Math.round((parseInt(r.bars, 10) || 0) * lpb);
    if (n > 0) want[String(r.name).toLowerCase().trim()] = n;
  }
  const issues = [];
  let cur = null, count = 0;
  const flush = () => { if (cur && want[cur] != null && count !== want[cur]) issues.push({ name: cur, want: want[cur], got: count }); };
  for (const raw of text.split('\n')) {
    const l = raw.trim();
    const tag = l.match(/^\[([^\]]{1,80})\]$/);
    if (tag) { flush(); cur = tag[1].split(/:|\s[-–]\s/)[0].trim().toLowerCase(); count = 0; continue; }
    if (l && cur) count++;
  }
  flush();
  return issues;
}

/* ── handler ───────────────────────────────────────────────────────────── */
module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(204).end();

  const json = (status, obj) => { res.setHeader('Content-Type', 'application/json'); res.status(status).end(JSON.stringify(obj)); };

  if (req.method === 'GET' && (req.query || {}).action === 'health') {
    return json(200, { ok: true, hasKey: !!(await anthropicKey()).key, models: MODELS });
  }
  if (req.method !== 'POST') return json(405, { ok: false, error: 'method' });

  let user;
  try {
    const auth = req.headers.authorization || '';
    user = verifyToken(auth.replace(/^Bearer\s+/i, '') || (req.body || {}).token);
  } catch (e) { return json(401, { ok: false, error: 'unauthorized' }); }

  const k = await anthropicKey(), apiKey = k.key;
  if (missing(k)) return json(503, { ok: false, error: missing(k) });

  const body = req.body || {};
  let userMsg;
  try { userMsg = buildUser(body); } catch (e) { return json(e.status || 400, { ok: false, error: e.message }); }

  try {
    const lim = await checkLimit(user.username || 'anon');
    if (!lim.ok) return json(429, { ok: false, error: 'daily_limit', used: lim.used, limit: lim.limit });
  } catch (e) { /* store hiccup → don't block generation */ }

  const model = body.model === 'fast' ? MODELS.fast : MODELS.quality;
  const client = new Anthropic({ apiKey });

  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('X-Accel-Buffering', 'no');
  res.status(200);
  if (typeof res.flushHeaders === 'function') res.flushHeaders();
  const send = obj => res.write(JSON.stringify(obj) + '\n');

  // Adaptive thinking shares max_tokens with the answer. The budget is bounded on purpose
  // (worst case ≈ 12K tokens) so a run that over-plans cannot burn money in a loop.
  // The skeleton pass rebuilds every section on the same syllables and new rhyme pairs, and writing a
  // new section into a song has to fit its story, meter and Style: without a planning phase the model
  // misses its own rhymes and writes generic lines, so these two always think.
  // A translation weighs every line against the original, so it always thinks, and more than the others.
  const translating = body.mode === 'translate' || body.mode === 'trCheck';
  const system = [{ type: 'text', text: TR.MODES.includes(body.mode) ? TR.SYSTEM : SYSTEM, cache_control: { type: 'ephemeral' } }];
  const mustThink = translating || (body.mode === 'synonyms' && body.level === 'skeleton') || (body.mode === 'section' && (body.op === 'write' || body.op === 'arrange'));
  const attempt = async (effort) => {
    let got = 0;
    const stream = client.messages.stream({
      model,
      max_tokens: translating ? 24000 : mustThink ? 16000 : 12000,
      // No thinking channel by default: even at low effort Opus planned for 60-90s before the first
      // line, which looks stuck. The system prompt already carries the craft rules. Set GEN_THINKING=adaptive
      // on the server to re-enable a (short) planning phase for the quality model.
      ...(mustThink ? { thinking: { type: 'adaptive' }, output_config: { effort: body.mode === 'translate' ? 'high' : 'medium' } }
        : body.model !== 'fast' && process.env.GEN_THINKING === 'adaptive' ? { thinking: { type: 'adaptive' }, output_config: { effort } } : { thinking: { type: 'disabled' } }),
      system,
      messages: [{ role: 'user', content: userMsg }],
    });
    stream.on('streamEvent', ev => {
      if (ev.type === 'content_block_start' && ev.content_block && ev.content_block.type === 'thinking') send({ status: 'thinking' });
    });
    let text = '';
    stream.on('text', delta => { if (!got) send({ status: 'writing' }); got += delta.length; text += delta; send({ t: delta }); });
    const final = await stream.finalMessage();
    return { final, got, text };
  };
  try {
    // Low effort everywhere: with this system prompt the models otherwise plan for a minute
    // before the first line; low keeps a short plan and starts writing within seconds.
    const effort = 'low';
    let result;
    try { result = await attempt(effort); }
    catch (e) {
      // Anthropic hiccup (overloaded / 5xx / dropped connection) before any text: one retry, no loop
      const st = e && e.status;
      const transient = st === 529 || st === 500 || st === 502 || st === 503 || (!st && /fetch|network|socket|ECONNRESET|terminated/i.test(e && e.message || ''));
      if (!transient) throw e;
      console.warn('generate: transient error, retrying once', st, e && e.message);
      send({ status: 'retry' });
      await new Promise(r => setTimeout(r, 1500));
      result = await attempt(effort);
    }
    const { final, got, text } = result;
    let cleaned = stripPreamble(text, body.mode);
    if (cleaned !== text) send({ replace: cleaned });
    const issues = got ? lineIssues(cleaned, body) : [];
    if (issues.length) {
      send({ status: 'fixing' });
      const fixMsg = 'Fix ONLY the line counts of these sections, keeping the same story, rhyme scheme and everything else unchanged. Return the COMPLETE song again, starting with the first section tag, nothing else.\n' +
        issues.map(i => `- [${i.name}]: must have exactly ${i.want} lyric lines (it has ${i.got})`).join('\n');
      try {
        const fix = await client.messages.create({
          model, max_tokens: 6000, thinking: { type: 'disabled' },
          system,
          messages: [{ role: 'user', content: userMsg }, { role: 'assistant', content: cleaned }, { role: 'user', content: fixMsg }],
        });
        const fixed = stripPreamble((fix.content || []).filter(c => c.type === 'text').map(c => c.text).join(''), body.mode);
        if (fixed && lineIssues(fixed, body).length < issues.length) { cleaned = fixed; send({ replace: cleaned }); }
      } catch (e) { console.warn('fix pass failed', e && e.message); }
    }
    // synonyms: lines that still keep a long run of the original get one repair round
    const runs = got ? runIssues(cleaned, body) : [];
    if (runs.length) {
      send({ status: 'fixing' });
      const fixMsg = `These lines still keep more than ${SYN_RUN} original words in a row (or no change at all). Break each run with one more change inside it, following every rule above (rhyme words stay locked, same syllables, same gender, repeated lines identical). Keep every other change you made. Return the COMPLETE answer again in the same format (CHANGES with every change, then LYRICS), nothing else.\n` +
        runs.map(r => `- ${r.now}`).join('\n');
      try {
        const fix = await client.messages.create({
          model, max_tokens: 8000, thinking: { type: 'disabled' },
          system,
          messages: [{ role: 'user', content: userMsg }, { role: 'assistant', content: cleaned }, { role: 'user', content: fixMsg }],
        });
        const fixed = stripPreamble((fix.content || []).filter(c => c.type === 'text').map(c => c.text).join(''), body.mode);
        const lyricsOf = t => { const i = t.search(/^[ \t]*LYRICS:[ \t]*$/mi), j = t.search(/^[ \t]*CHANGES:[ \t]*$/mi); return i < 0 ? [] : synLyricLines(t.slice(t.indexOf('\n', i) + 1, j > i ? j : undefined)); };
        const sameShape = fixed && lyricsOf(fixed).length === synLyricLines(body.fixText).length;
        if (sameShape && runIssues(fixed, body).length < runs.length) { cleaned = fixed; send({ replace: cleaned }); }
        console.log('synonyms: run repair', runs.length, '→', sameShape ? runIssues(fixed, body).length : 'rejected');
      } catch (e) { console.warn('run repair failed', e && e.message); }
    }
    // translation: a line that was skipped would leave a hole next to its Hebrew line
    const holes = got ? TR.missing(cleaned, body) : [];
    if (holes.length) {
      send({ status: 'fixing' });
      try {
        const fix = await client.messages.create({
          model, max_tokens: 4000, thinking: { type: 'disabled' }, system,
          messages: [{ role: 'user', content: userMsg }, { role: 'assistant', content: cleaned }, { role: 'user', content: TR.askMissing(holes) }],
        });
        cleaned = TR.addMissing(cleaned, (fix.content || []).filter(c => c.type === 'text').map(c => c.text).join(''), holes);
        send({ replace: cleaned });
      } catch (e) { console.warn('missing lines failed', e && e.message); }
    }
    if (!got && final.stop_reason === 'max_tokens') {
      console.warn('generate: thinking overflow', model, final.usage && final.usage.output_tokens);
      send({ error: 'thinking_overflow', model });
      return res.end();
    }
    send({ done: true, model, stop: final.stop_reason, usage: {
      in: final.usage.input_tokens, out: final.usage.output_tokens,
      cacheRead: final.usage.cache_read_input_tokens || 0, cacheWrite: final.usage.cache_creation_input_tokens || 0,
    } });
  } catch (e) {
    const status = e && e.status;
    const code = refusal(e) || (status === 429 ? 'anthropic_rate_limit' : status === 404 ? 'model_not_found'
      : status === 529 ? 'anthropic_overloaded' : status >= 500 ? 'anthropic_down' : status === 400 ? 'bad_request' : 'api_error');
    console.error('generate:', code, e && e.message);
    // (for a refused key the code says it all; the raw answer would only confuse)
    send({ error: code, message: refusal(e) ? '' : (e && e.message || '').slice(0, 300), model });
  }
  res.end();
};
