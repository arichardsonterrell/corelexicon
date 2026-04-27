require('dotenv').config();
const express = require('express');
const cors = require('cors');
const Anthropic = require('@anthropic-ai/sdk');

const app = express();
const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// Allow localhost (dev) and any github.io subdomain (GitHub Pages production)
const corsOptions = {
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ||
      /^https:\/\/[^/]+\.github\.io/.test(origin)
    ) return callback(null, true);
    callback(null, false);
  },
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type'],
};
app.use(cors(corsOptions));
app.use(express.json({ limit: '50kb' }));

// ── Core vocabulary data ─────────────────────────────────────────────────────
// Substitution groups are objects { display, forms }; plain words are strings.
const TASKS = {
  1: {
    name: 'Peanut Butter and Jelly Sandwich',
    nouns: ['bread', 'butter', 'peanut', 'jelly', 'knife', 'piece', 'jar', 'side', 'sandwich', 'slice'],
    verbs: ['put', 'get', 'take', 'spread', 'have', 'cut', 'go', 'open', 'make', 'eat'],
    functionWords: [],
    substitutionNotes: [],
  },
  2: {
    name: 'Cinderella Story Retell',
    nouns: [
      'Cinderella', 'ball', 'prince', 'slipper',
      { display: 'mother / stepmother', forms: ['mother', 'stepmother'] },
      'dress',
      { display: 'daughter / stepdaughter', forms: ['daughter', 'stepdaughter'] },
      'fairy', 'godmother',
      { display: 'sister / stepsister', forms: ['sister', 'stepsister'] },
    ],
    verbs: [
      'be', 'go', 'have', 'get', 'come', 'do', 'say', 'try',
      { display: 'marry / remarry', forms: ['marry', 'remarry'] },
      'know',
    ],
    functionWords: [],
    substitutionNotes: [
      '"mother" OR "stepmother" counts as 1 vocabulary item (noun)',
      '"daughter" OR "stepdaughter" counts as 1 vocabulary item (noun)',
      '"sister" OR "stepsister" counts as 1 vocabulary item (noun)',
      '"marry" OR "remarry" counts as 1 vocabulary item (verb)',
    ],
  },
  3: {
    name: 'Broken Window',
    nouns: ['ball', 'boy', 'lamp', 'soccer', 'window'],
    verbs: ['be', 'break', 'go', 'kick', 'look', 'play', 'sit'],
    functionWords: ['a', 'and', 'he', 'in', 'it', 'of', 'out', 'over', 'the', 'through', 'to', 'up'],
    substitutionNotes: [],
  },
  4: {
    name: 'Refused Umbrella',
    nouns: [
      'boy', 'home', 'school', 'umbrella',
      { display: 'mother / mom / ma / parent', forms: ['mother', 'mom', 'ma', 'parent'] },
    ],
    verbs: ['get', 'have', 'need', 'rain', 'say', 'start', 'take', 'walk'],
    functionWords: ['a', 'back', 'in', 'little', 'not', 'out', 'she', 'so', 'that', 'then', 'wet', 'you', 'and', 'be', 'do', 'go', 'he', 'I', 'it', 'to', 'with'],
    substitutionNotes: [
      '"mother", "mom", "ma", or "parent" all count as 1 vocabulary item (noun)',
    ],
  },
  5: {
    name: 'Cat Rescue',
    nouns: [
      'cat', 'department', 'dog', 'fire', 'fireman', 'girl', 'ladder', 'tree',
      { display: 'father / dad / pa / pop / parent', forms: ['father', 'dad', 'pa', 'pop', 'parent'] },
    ],
    verbs: ['bark', 'call', 'climb', 'come', 'get', 'go', 'have', 'stick'],
    functionWords: ['a', 'and', 'be', 'down', 'he', 'in', 'little', 'not', 'out', 'she', 'so', 'the', 'their', 'there', 'to', 'up', 'with'],
    substitutionNotes: [
      '"father", "dad", "pa", "pop", or "parent" all count as 1 vocabulary item (noun)',
    ],
  },
};

// Flatten task vocab into an indexed word list for prompt construction
function buildWordIndex(task) {
  const index = [];
  const addWords = (words, category) => {
    words.forEach(word => {
      if (typeof word === 'string') {
        index.push({ display: word, forms: [word], category, isSubstitution: false });
      } else {
        index.push({ display: word.display, forms: word.forms, category, isSubstitution: true });
      }
    });
  };
  addWords(task.nouns, 'noun');
  addWords(task.verbs, 'verb');
  addWords(task.functionWords, 'functionWord');
  return index;
}

function buildPrompt(task, wordIndex, speechSample) {
  const wordLines = wordIndex.map((w, i) => {
    const catLabel = w.category === 'functionWord' ? 'function word' : w.category;
    const subNote = w.isSubstitution ? ` — SUBSTITUTION GROUP, accept any of: [${w.forms.join(', ')}]` : '';
    return `  ID ${i}: "${w.display}" [${catLabel}]${subNote}`;
  }).join('\n');

  const subRules = task.substitutionNotes.length > 0
    ? `\nSUBSTITUTION RULES:\n${task.substitutionNotes.map(r => `  - ${r}`).join('\n')}\n`
    : '';

  return `You are a clinical speech-language pathology assistant performing a core vocabulary analysis.

TASK: ${task.name}

PATIENT SPEECH SAMPLE:
"""
${speechSample.trim()}
"""

MATCHING RULES:
1. Match all words CASE-INSENSITIVELY.
2. VERBS — match all grammatical inflections (any tense, conjugation, or participle):
   go→went/goes/going/gone | be→is/are/was/were/been/being | have→has/had/having |
   get→gets/got/gotten/getting | come→came/comes/coming | do→does/did/doing/done |
   say→says/said/saying | make→makes/made/making | know→knows/knew/known/knowing |
   break→broke/broken/breaks/breaking | try→tries/tried/trying | put→puts/putting |
   take→took/taken/takes/taking | spread→spreads/spreading | cut→cuts/cutting |
   open→opened/opens/opening | eat→ate/eaten/eats/eating | kick→kicked/kicks/kicking |
   look→looked/looks/looking | play→played/plays/playing | sit→sat/sits/sitting |
   need→needs/needed/needing | rain→rained/rains/raining | start→started/starts/starting |
   walk→walked/walks/walking | bark→barked/barks/barking | call→called/calls/calling |
   climb→climbed/climbs/climbing | stick→stuck/sticks/sticking | marry→married/marries/marrying |
   remarry→remarried/remarries/remarrying
3. NOUNS — match plurals and common morphological variants (sandwich→sandwiches, etc.).
4. FUNCTION WORDS — match EXACT word only (case-insensitive), as a standalone word.
   "the" does NOT match "there" or "then". "in" does NOT match "into" or "begin".
   Contractions count: "it's"→"it", "he's"→"he", "I'm"→"I", "that's"→"that", "she's"→"she".
5. SUBSTITUTION GROUPS — if ANY form in the group appears in the sample, the group is PRESENT.
   Always report which specific form was found using "foundAs".
6. Do NOT count a word if it only appears as part of a longer word (word boundaries matter).
7. Only score core vocabulary words. Ignore any extra words in the sample.
${subRules}
WORDS TO ANALYZE:
${wordLines}

Return ONLY valid JSON — no markdown, no explanation, no code block:
{
  "results": [
    {"id": 0, "present": true, "foundAs": "went"},
    {"id": 1, "present": false},
    ...
  ]
}

Rules for the JSON:
- Include exactly one object per ID, from 0 to ${wordIndex.length - 1}.
- Include "foundAs" ONLY when the word IS present AND either: (a) it is a substitution group (always show which form), or (b) the form found differs from the canonical display word.
- "foundAs" should be the actual word(s) from the speech sample.`;
}

// ── Health check ─────────────────────────────────────────────────────────────
app.get('/health', (_req, res) => res.json({ status: 'ok' }));

// ── POST /api/analyze-sample ─────────────────────────────────────────────────
app.post('/api/analyze-sample', async (req, res) => {
  const { taskId, speechSample } = req.body;

  if (!taskId || ![1, 2, 3, 4, 5].includes(Number(taskId))) {
    return res.status(400).json({ error: 'taskId must be 1–5' });
  }
  if (!speechSample || typeof speechSample !== 'string' || !speechSample.trim()) {
    return res.status(400).json({ error: 'speechSample is required' });
  }

  const task = TASKS[Number(taskId)];
  const wordIndex = buildWordIndex(task);
  const prompt = buildPrompt(task, wordIndex, speechSample);

  const MAX_ATTEMPTS = 2;
  let lastError = null;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const message = await client.messages.create({
        model: 'claude-sonnet-4-6',
        max_tokens: 2000,
        messages: [{ role: 'user', content: prompt }],
      });

      const raw = message.content[0].text.trim();
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error('No JSON found in Claude response');

      const data = JSON.parse(jsonMatch[0]);
      if (!Array.isArray(data.results)) throw new Error('Invalid response schema');

      // Map results by id; default to absent if an id is missing
      const resultMap = {};
      data.results.forEach(r => { if (typeof r.id === 'number') resultMap[r.id] = r; });

      const nouns        = { present: [], absent: [], total: 0 };
      const verbs        = { present: [], absent: [], total: 0 };
      const functionWords = { present: [], absent: [], total: 0 };

      wordIndex.forEach((item, i) => {
        const r      = resultMap[i] || { present: false };
        const bucket = item.category === 'noun' ? nouns
                     : item.category === 'verb' ? verbs
                     : functionWords;

        bucket.total++;
        const entry = {
          word: item.display,
          isSubstitution: item.isSubstitution,
          ...(r.foundAs ? { foundAs: r.foundAs } : {}),
        };
        (r.present ? bucket.present : bucket.absent).push(entry);
      });

      const totalPresent = nouns.present.length + verbs.present.length + functionWords.present.length;
      const totalWords   = nouns.total + verbs.total + functionWords.total;

      res.set('Cache-Control', 'no-store');
      return res.json({
        taskId: Number(taskId),
        taskName: task.name,
        speechSample: speechSample.trim(),
        nouns,
        verbs,
        functionWords,
        overall: { present: totalPresent, total: totalWords },
      });
    } catch (err) {
      console.error(`[analyze-sample] Attempt ${attempt} error:`, err.message);
      lastError = err;
    }
  }

  res.status(500).json({ error: lastError?.message || 'Failed to analyze sample. Please try again.' });
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`CoreLexicon backend running on http://localhost:${PORT}`);
});
