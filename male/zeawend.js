// =====================================================================
// Zeawend: the MAL script ("Mechanically Advanced Language system")
// =====================================================================
//
// Standalone (no engine dependency; it hooks into p5 when p5 is loaded).
// Global: Zeawend.
//
// Text is written in its Latin spelling and drawn as Zeawend glyphs:
//
//   textFont('zeawend'); text('zeawend', x, y);           // any p5 text() call
//   button.format.text.font = 'zeawend';                   // any engine UI label
//   Zeawend.render(ctx, { text: 'zeawend', font: 'zeawend', size: 32 }, x, y);
//   Zeawend.draw(ctx, 'zeawend', x, y, { size: 32, color: '#fff' });
//
// and read aloud in other languages through each glyph's pronunciation:
//
//   Zeawend.read('zeawend', 'japanese')  -> 'ジウェンド'
//   Zeawend.read('zeawend', 'ipa')       -> 'ziːwɛnd'
//   Zeawend.read('zeawend', 'english')   -> 'zeewend'
//   Zeawend.read('zeawend', 'dutch')     -> 'ziewend'
//   Zeawend.read('zeawend', 'latin')     -> 'zeawend'  (the canonical spelling)
//
// Spelling (the Latin column of the manuscript). Longest match wins, so "ea",
// "oo", "ch", "th", "sh" are one glyph each; write "|" between two letters to
// keep them apart ("t|h" = t + h). "|" is never drawn. Upper case reads as
// lower case. Anything that isn't a Zeawend spelling (digits, punctuation, the
// letters c / q / x) is drawn in Zeawend.fallbackFont.
//
//   a   bAt      i   bIt     e   bEt     o   bOt  (also ó)   u   bUt (also ù)
//   ea  bEAt (also ee)       oo  mOOn    ō   bOAt (also oa)
//   k  t  s  n  m  h  b  w  f  j(Jump)  r      (basic consonants)
//   g  ch | d  th(THat) | z  sh | l | p | y | v   (sub-glyphs: base + mark)
//   '   small pause          :   held sound (also ː)
//
// Combinations read as one sound: j+z = "jz" (ʒ, meaSure), j+v = "jv" (ʒ + v),
// t+s = "ts" (TSunami). They are still written as two glyphs.
//
// ---------------- Writing a glyph ----------------
// Each entry of GLYPHS is how one character is written, pen stroke by pen stroke:
//
//   ea: { w: 76, strokes: ['M8 50 Q30 22 72 10', 'M32 30 L34 98', 'M58 30 L58 64'], dots: [[x, y]] },
//
//   * The box is 100 units tall: y 0 is the top, y 100 the baseline (the
//     line the letter sits on); x 0 is the left edge. `w` is where the next
//     glyph starts (Zeawend.metrics.gap is added after it).
//   * `strokes` is a list of pen strokes; each is an SVG path string, drawn
//     with a round pen (Zeawend.metrics.weight units wide):
//       M x y              put the pen down here (every stroke starts with it)
//       L x y              straight line to x y
//       Q cx cy x y        curve to x y, pulled toward the control point cx cy
//       C c1x c1y c2x c2y x y   curve with two control points
//       a rx ry 0 1 0 dx dy     an arc (ring(x, y, r) writes a small circle)
//   * `dots` are filled dots ([x, y], Zeawend.metrics.dot units in radius).
//
// The easy way: tools/zeawend_sheet.html has a glyph editor. Pick a glyph,
// load a photo of the handwriting behind the grid, trace it with the mouse
// (each drag is one stroke, a click is a dot), and copy the line it writes
// into GLYPHS here. Zeawend.setGlyph(id, spec) changes one while running.
// =====================================================================

const Zeawend = (() => {

    // ---------------- shapes ----------------

    const ring = (x, y, r) => `M${x - r} ${y} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0`;

    // Base shapes shared by a glyph and its sub-glyphs (traced from the manuscript).
    const BASE = {
        cT:   ['M24 52 Q10 62 12 78 Q14 90 28 84', 'M32 28 L84 26', 'M62 28 Q60 62 66 96'],   // k: a little c, and a T
        ram:  ['M22 6 Q30 34 46 50 Q68 70 56 90 Q44 102 30 90 Q20 74 44 50 Q58 34 66 6'],    // t: arms crossing into a loop
        arch: ['M12 64 Q22 36 44 36 Q62 38 62 96', 'M50 26 L64 4'],                           // z / s: an arch with an accent
        nd:   ['M38 10 L70 94', 'M54 50 Q28 44 20 66 Q16 82 22 96'],                          // n / l
        bv:   ['M8 28 L30 94', 'M36 18 L54 80 L70 22', 'M86 32 L64 94'],                       // b / p: \ V /
        wh:   ['M8 26 L26 64', 'M22 44 Q40 24 62 30 Q80 38 72 64 Q64 84 46 96'],               // w / y
        fc:   ['M42 6 Q40 38 52 40 Q64 40 76 30', 'M38 40 Q14 56 18 80 Q22 96 48 94'],          // f / v
        paren:['M30 8 Q6 52 30 96'],                                                          // o / ō
    };

    // id -> { strokes, dots, w (advance in units) }. See "Writing a glyph" above.
    const GLYPHS = {
        // vowels
        a:  { w: 90, strokes: ['M14 6 L44 96 L67 27', ring(70.5, 15, 10)] },
        i:  { w: 72, strokes: ['M10 99 Q9 56 11 52 Q12 48 15 43 Q18 38 21 36 Q24 33 29 31 Q34 28 62 23', 'M50 50 Q52 88 50 97'], dots: [[10, 10]] },
        e:  { w: 82, strokes: ['M21 1 Q21 12 19 16 Q17 20 13 24 Q9 28 3 32', 'M19 19 Q51 19 55 21 Q59 22 62 26 Q64 29 65 32 Q65 35 65 41 Q64 46 61 56 Q58 65 53 74 Q48 83 37 93', 'M36 47 Q33 54 31 58 Q28 62 15 76'] },
        o:  { w: 74, strokes: ['M30 8 Q6 52 30 96', 'M48 40 L66 52 L50 64'] },
        u:  { w: 90, strokes: [ring(12, 12, 9), 'M23 13 L84 12', 'M84 13 Q69 49 55 93', 'M46 38 Q43 51 31 79'] },
        ea: { w: 76, strokes: ['M6 35 Q23 29 37 21 Q51 13 62 3', 'M39 21 Q38 78 39 98', 'M55 32 L56 68'] },
        oo: { w: 88, strokes: ['M22 12 Q8 12 8 24 Q8 34 14 40', 'M30 28 L84 26 L52 98'], dots: [[44, 52]] },
        o_: { w: 74, strokes: ['M30 8 Q6 52 30 96', 'M48 40 L66 52 L50 64'], dots: [[36, 52]] },
        // basic consonants
        k:  { w: 88, strokes: ['M6 24 L81 24', 'M9 55 Q7 62 7 66 Q6 69 7 72 Q8 75 12 77 Q16 78 31 77', 'M54 24 Q69 49 84 81'] },
        t:  { w: 80, strokes: ['M22 6 Q30 34 46 50 Q68 70 56 90 Q44 102 30 90 Q20 74 44 50 Q58 34 66 6'] },
        s:  { w: 80, strokes: ['M6 46 Q33 45 41 47 Q49 49 53 51 Q56 53 60 62 Q64 71 66 78 Q68 84 69 96', 'M34 65 Q20 86 13 93', 'M55 38 L73 9'] },
        n:  { w: 80, strokes: ['M38 10 L70 94', 'M54 50 Q28 44 20 66 Q16 82 22 96'] },
        m:  { w: 84, strokes: ['M76 4 Q82 60 46 98', 'M56 26 Q24 26 31 38 Q38 49 42 57'] },
        h:  { w: 94, strokes: ['M16 95 Q47 51 49 50 Q51 48 77 98', 'M24 59 Q11 43 6 39', 'M74 63 Q87 45 91 42'], dots: [[50, 30]] },
        b:  { w: 94, strokes: ['M24 44 L49 86', 'M49 86 Q52 81 78 45', 'M6 46 Q13 55 28 87', 'M68 90 Q75 79 79 72 Q83 64 91 52'] },
        w:  { w: 86, strokes: ['M8 26 L26 64', 'M22 44 Q40 24 62 30 Q80 38 72 64 Q64 84 46 96'] },
        f:  { w: 82, strokes: ['M55 5 Q52 22 55 27 Q57 31 61 34 Q65 36 78 35', 'M53 24 Q43 25 37 27 Q31 28 25 31 Q18 34 15 40 Q11 45 9 52 Q7 58 8 64 Q8 69 10 73 Q12 77 23 83 Q34 88 51 90'] },
        j:  { w: 88, strokes: ['M44 96 Q46 93 45 77 Q44 60 45 36', 'M16 47 Q22 29 26 24 Q30 18 34 16 Q37 14 43 12 Q49 10 65 11', 'M57 41 Q63 35 69 25 Q74 15 84 4'] },
        r:  { w: 76, strokes: [ring(21, 78, 15), 'M20 50 Q19 19 20 5', 'M34 17 Q39 15 44 15 Q48 15 51 17 Q53 18 56 22 Q58 25 61 33 Q63 40 64 46 Q64 52 63 87'] },
        // sub-glyphs (a base glyph plus a mark)
        g:  { w: 88, strokes: ['M6 24 L81 24', 'M54 24 Q69 49 84 81', 'M4 75 Q12 74 16 72 Q20 70 22 67 Q24 63 24 52'] },
        ch: { w: 88, strokes: ['M6 24 L81 24', 'M9 55 Q7 62 7 66 Q6 69 7 72 Q8 75 12 77 Q16 78 31 77', 'M54 24 Q69 49 84 81'], dots: [[39, 51]] },
        d:  { w: 80, strokes: ['M22 6 Q30 34 46 50 Q68 70 56 90 Q44 102 30 90 Q20 74 44 50 Q58 34 66 6', 'M45 17 L45 4'] },
        th: { w: 80, strokes: ['M22 6 Q30 34 46 50 Q68 70 56 90 Q44 102 30 90 Q20 74 44 50 Q58 34 66 6'], dots: [[44, 22]] },
        z:  { w: 80, strokes: ['M6 46 Q33 45 41 47 Q49 49 53 51 Q56 53 60 62 Q64 71 66 78 Q68 84 69 96', 'M55 38 L73 9'], dots: [[30, 73]] },
        sh: { w: 78, strokes: ['M75 47 Q46 46 37 49 Q27 52 24 56 Q20 59 17 67 Q14 75 5 92', 'M36 37 Q41 29 49 22 Q56 14 66 6'], dots: [[49, 73]] },
        l:  { w: 80, strokes: ['M38 10 L70 94', 'M54 50 Q28 44 20 66 Q16 82 22 96'], dots: [[41, 76]] },
        p:  { w: 94, strokes: ['M24 44 L49 86', 'M49 86 Q52 81 78 45', 'M6 46 Q13 55 28 87', 'M68 90 Q75 79 79 72 Q83 64 91 52'], dots: [[50, 50]] },
        y:  { w: 86, strokes: ['M8 26 L26 64', 'M22 44 Q40 24 62 30 Q80 38 72 64 Q64 84 46 96'], dots: [[48, 56]] },
        v:  { w: 82, strokes: ['M55 5 Q52 22 55 27 Q57 31 61 34 Q65 36 78 35', 'M53 24 Q43 25 37 27 Q31 28 25 31 Q18 34 15 40 Q11 45 9 52 Q7 58 8 64 Q8 69 10 73 Q12 77 23 83 Q34 88 51 90'], dots: [[40, 58]] },
        // marks
        pause: { w: 84, strokes: [ring(16, 15, 10), 'M26 15 L75 14', 'M75 14 Q59 29 57 33 Q54 36 43 45', 'M25 36 Q17 46 16 51 Q14 55 14 60 Q13 65 15 69 Q17 73 22 76 Q26 79 30 80 Q33 81 37 81 Q41 81 44 80 Q47 79 54 74 Q61 69 71 56'] },
        hold:  { w: 92, strokes: ['M3 16 Q20 15 24 18 Q27 20 30 26 Q32 31 35 53 Q38 75 42 85 Q46 94 51 96 Q56 98 64 98 Q72 98 78 95 Q84 92 89 85', 'M15 36 L16 98', ring(65, 60, 12)] },
    };

    // ---------------- spelling and pronunciation ----------------

    // Every glyph: its canonical Latin spelling, other spellings, the manuscript's
    // example word (capitals = the sound), IPA, and readings. `kind` is
    // 'vowel' / 'consonant' / 'mark'. `kana` is the katakana row a, i, u, e, o
    // (consonants) or the column a vowel takes (vowels); `alone` is a consonant
    // with no vowel after it.
    const LETTERS = [
        { id: 'a',  latin: 'a',  kind: 'vowel', word: 'bAt',  ipa: 'æ',  col: 'a', english: 'a',  dutch: 'e' },
        { id: 'i',  latin: 'i',  kind: 'vowel', word: 'bIt',  ipa: 'ɪ',  col: 'i', english: 'i',  dutch: 'i' },
        { id: 'e',  latin: 'e',  kind: 'vowel', word: 'bEt',  ipa: 'ɛ',  col: 'e', english: 'e',  dutch: 'e' },
        { id: 'o',  latin: 'o',  alt: ['ó'], kind: 'vowel', word: 'bOt',  ipa: 'ɒ', col: 'a', english: 'o',  dutch: 'o' },
        { id: 'u',  latin: 'u',  alt: ['ù'], kind: 'vowel', word: 'bUt',  ipa: 'ʌ', col: 'a', english: 'u',  dutch: 'a' },
        { id: 'ea', latin: 'ea', alt: ['ee'], kind: 'vowel', word: 'bEAt', ipa: 'iː', col: 'i', english: 'ee', dutch: 'ie' },
        { id: 'oo', latin: 'oo', kind: 'vowel', word: 'mOOn', ipa: 'uː', col: 'u', english: 'oo', dutch: 'oe' },
        { id: 'o_', latin: 'ō',  alt: ['oa'], kind: 'vowel', word: 'bOAt', ipa: 'oʊ', col: 'o', long: true, english: 'oh', dutch: 'oo' },

        { id: 'k',  latin: 'k',  kind: 'consonant', word: 'Kat',  ipa: 'k',  kana: 'カキクケコ', alone: 'ク' },
        { id: 'g',  latin: 'g',  kind: 'consonant', word: 'Gun',  ipa: 'ɡ',  kana: 'ガギグゲゴ', alone: 'グ' },
        { id: 'ch', latin: 'ch', kind: 'consonant', word: 'CHat', ipa: 'tʃ', kana: ['チャ', 'チ', 'チュ', 'チェ', 'チョ'], alone: 'チ', dutch: 'tsj' },
        { id: 't',  latin: 't',  kind: 'consonant', word: 'Tap',  ipa: 't',  kana: ['タ', 'ティ', 'トゥ', 'テ', 'ト'], alone: 'ト' },
        { id: 'd',  latin: 'd',  kind: 'consonant', word: 'Dog',  ipa: 'd',  kana: ['ダ', 'ディ', 'ドゥ', 'デ', 'ド'], alone: 'ド' },
        { id: 'th', latin: 'th', kind: 'consonant', word: 'THat', ipa: 'ð',  kana: 'ザジズゼゾ', alone: 'ズ', dutch: 'dh' },
        { id: 's',  latin: 's',  kind: 'consonant', word: 'Sap',  ipa: 's',  kana: 'サシスセソ', alone: 'ス' },
        { id: 'z',  latin: 'z',  kind: 'consonant', word: 'Zap',  ipa: 'z',  kana: 'ザジズゼゾ', alone: 'ズ' },
        { id: 'sh', latin: 'sh', kind: 'consonant', word: 'SHake', ipa: 'ʃ', kana: ['シャ', 'シ', 'シュ', 'シェ', 'ショ'], alone: 'シュ', dutch: 'sj' },
        { id: 'n',  latin: 'n',  kind: 'consonant', word: 'Nap',  ipa: 'n',  kana: 'ナニヌネノ', alone: 'ン' },
        { id: 'l',  latin: 'l',  kind: 'consonant', word: 'Lap',  ipa: 'l',  kana: 'ラリルレロ', alone: 'ル' },
        { id: 'm',  latin: 'm',  kind: 'consonant', word: 'Map',  ipa: 'm',  kana: 'マミムメモ', alone: 'ム' },
        { id: 'h',  latin: 'h',  kind: 'consonant', word: 'Hat',  ipa: 'h',  kana: 'ハヒフヘホ', alone: 'フ' },
        { id: 'b',  latin: 'b',  kind: 'consonant', word: 'Bat',  ipa: 'b',  kana: 'バビブベボ', alone: 'ブ' },
        { id: 'p',  latin: 'p',  kind: 'consonant', word: 'Pat',  ipa: 'p',  kana: 'パピプペポ', alone: 'プ' },
        { id: 'w',  latin: 'w',  kind: 'consonant', word: 'What', ipa: 'w',  kana: ['ワ', 'ウィ', 'ウ', 'ウェ', 'ウォ'], alone: 'ウ' },
        { id: 'y',  latin: 'y',  kind: 'consonant', word: 'Yes',  ipa: 'j',  kana: ['ヤ', 'イ', 'ユ', 'イェ', 'ヨ'], alone: 'イ', dutch: 'j' },
        { id: 'f',  latin: 'f',  kind: 'consonant', word: 'Fat',  ipa: 'f',  kana: ['ファ', 'フィ', 'フ', 'フェ', 'フォ'], alone: 'フ' },
        { id: 'v',  latin: 'v',  kind: 'consonant', word: 'Vet',  ipa: 'v',  kana: ['ヴァ', 'ヴィ', 'ヴ', 'ヴェ', 'ヴォ'], alone: 'ヴ' },
        { id: 'j',  latin: 'j',  kind: 'consonant', word: 'Jump', ipa: 'dʒ', kana: ['ジャ', 'ジ', 'ジュ', 'ジェ', 'ジョ'], alone: 'ジ', dutch: 'dzj' },
        { id: 'r',  latin: 'r',  kind: 'consonant', word: 'Rat',  ipa: 'ɹ',  kana: 'ラリルレロ', alone: 'ル' },

        { id: 'pause', latin: "'", kind: 'mark', word: '(small pause)', ipa: '|', english: '-', dutch: '-' },
        { id: 'hold',  latin: ':', alt: ['ː'], kind: 'mark', word: '(held sound)', ipa: 'ː', english: '-', dutch: '-' },
    ];

    // Sounds made by two glyphs together (the manuscript's combinations).
    // Each becomes one pseudo-letter while reading.
    const COMBOS = [
        { ids: ['j', 'z'], id: 'jz', ipa: 'ʒ',  english: 'zh', dutch: 'zj', kana: ['ジャ', 'ジ', 'ジュ', 'ジェ', 'ジョ'], alone: 'ジュ', word: 'meaSure' },
        { ids: ['j', 'v'], id: 'jv', ipa: 'ʒv', english: 'zhv', dutch: 'zjv', kana: ['ジュヴァ', 'ジュヴィ', 'ジュヴ', 'ジュヴェ', 'ジュヴォ'], alone: 'ジュヴ', word: '(jz + v)' },
        { ids: ['t', 's'], id: 'ts', ipa: 'ts', english: 'ts', dutch: 'ts', kana: ['ツァ', 'ツィ', 'ツ', 'ツェ', 'ツォ'], alone: 'ツ', word: 'TSunami' },
    ];

    const VOWEL_KANA = { a: 'ア', i: 'イ', u: 'ウ', e: 'エ', o: 'オ' };
    const COL = { a: 0, i: 1, u: 2, e: 3, o: 4 };

    const BY_ID = {};
    const SPELL = [];   // [spelling, id], longest first
    function index() {
        for (const k in BY_ID) delete BY_ID[k];
        SPELL.length = 0;
        for (const L of LETTERS) {
            if (typeof L.kana === 'string') L.kana = [...L.kana];
            BY_ID[L.id] = L;
            for (const s of [L.latin, ...(L.alt || [])]) SPELL.push([s.toLowerCase(), L.id]);
        }
        for (const C of COMBOS) BY_ID[C.id] = Object.assign({ kind: 'consonant', latin: C.ids.join('') }, C);
        SPELL.sort((a, b) => b[0].length - a[0].length);
    }
    index();

    const LANG = {
        japanese: 'japanese', ja: 'japanese', jp: 'japanese', katakana: 'japanese', kana: 'japanese', '日本語': 'japanese',
        english: 'english', en: 'english',
        dutch: 'dutch', nl: 'dutch', nederlands: 'dutch',
        ipa: 'ipa', latin: 'latin', zeawend: 'latin',
    };

    // ---------------- parsing ----------------

    /**
     * Splits Latin-spelled text into tokens:
     *   { type: 'glyph', id, src }   a Zeawend letter
     *   { type: 'space', src }       whitespace
     *   { type: 'raw', src }         anything else (drawn in the fallback font)
     * "|" separates letters and makes no token.
     */
    function parse(text) {
        const out = [];
        const s = String(text == null ? '' : text);
        const low = s.toLowerCase();
        let i = 0;
        outer: while (i < s.length) {
            const c = s[i];
            if (c === '|') { i++; continue; }
            if (/\s/.test(c)) { out.push({ type: 'space', src: c }); i++; continue; }
            for (const [sp, id] of SPELL) {
                if (low.startsWith(sp, i)) {
                    out.push({ type: 'glyph', id, src: s.substr(i, sp.length) });
                    i += sp.length;
                    continue outer;
                }
            }
            out.push({ type: 'raw', src: c });
            i++;
        }
        return out;
    }

    /** Glyph tokens with the combinations (jz, jv, ts) merged. */
    function sounds(tokens) {
        const out = [];
        for (let i = 0; i < tokens.length; i++) {
            const t = tokens[i], n = tokens[i + 1];
            if (t.type === 'glyph' && n && n.type === 'glyph') {
                const C = COMBOS.find(c => c.ids[0] === t.id && c.ids[1] === n.id);
                if (C) { out.push({ type: 'glyph', id: C.id, src: t.src + n.src }); i++; continue; }
            }
            out.push(t);
        }
        return out;
    }

    // ---------------- reading ----------------

    function langOf(lang) {
        if (lang == null && typeof World !== 'undefined' && World.active) lang = World.active.language;
        const k = String(lang || 'latin').toLowerCase();
        return LANG[k] || (typeof World !== 'undefined' && World.languageName && LANG[World.languageName(k)]) || 'latin';
    }

    function katakana(tokens) {
        let out = '';
        const L = (t) => t && t.type === 'glyph' ? BY_ID[t.id] : null;
        for (let i = 0; i < tokens.length; i++) {
            const t = tokens[i];
            if (t.type !== 'glyph') { out += t.type === 'space' ? ' ' : t.src; continue; }
            const g = L(t), next = L(tokens[i + 1]);
            if (g.id === 'hold') { out += 'ー'; continue; }
            if (g.id === 'pause') { out += next && next.kind === 'consonant' ? 'ッ' : '・'; continue; }
            if (g.kind === 'vowel') {
                out += VOWEL_KANA[g.col] + (g.long ? 'ー' : '');
                continue;
            }
            if (next && next.kind === 'vowel') {
                out += g.kana[COL[next.col]] + (next.long ? 'ー' : '');
                i++;
            } else out += g.alone;
        }
        return out;
    }

    /**
     * Reads Latin-spelled Zeawend text in a language:
     *   'japanese' (katakana), 'english' / 'dutch' (a respelling a reader of that
     *   language says right), 'ipa', or 'latin' (the canonical spelling).
     * Language names / codes go through World.languageName when the engine is
     * loaded; with no language, the active World's language is used.
     */
    function read(text, lang) {
        const l = langOf(lang);
        const tokens = sounds(parse(text));
        if (l === 'japanese') return katakana(tokens);
        let out = '';
        for (const t of tokens) {
            if (t.type !== 'glyph') { out += t.src; continue; }
            const g = BY_ID[t.id];
            if (l === 'ipa') out += g.ipa;
            else if (l === 'latin') out += g.latin;
            else out += g[l] != null ? g[l] : g.latin;
        }
        return out;
    }

    // ---------------- drawing ----------------

    const paths = {};
    function pathsOf(id) {
        if (paths[id]) return paths[id];
        const g = GLYPHS[id];
        return (paths[id] = g.strokes.map(s => (typeof Path2D !== 'undefined' ? new Path2D(s) : null)));
    }

    const M = {
        em: 0.78,       // glyph box height (100 units) as a share of the font size
        gap: 12,        // units between glyphs
        space: 40,      // units for a space
        weight: 8,      // stroke width in units
        dot: 6,         // dot radius in units
    };

    let measureCtx = null;
    function mctx() {
        if (!measureCtx && typeof document !== 'undefined') measureCtx = document.createElement('canvas').getContext('2d');
        return measureCtx;
    }

    function fontString(size, family) { return `${size}px ${family || api.fallbackFont}`; }

    // Every token takes its width plus one gap (half before it, half after), so two
    // pieces drawn side by side (colorText's colored parts) are spaced like one.

    /** Width in pixels of `text` drawn at `size`. */
    function measure(text, size = 16, opts = {}) {
        const k = size * M.em / 100;
        let w = 0;
        for (const t of parse(unmark(text))) {
            w += M.gap * k;
            if (t.type === 'glyph') w += GLYPHS[t.id].w * k;
            else if (t.type === 'space') w += M.space * k;
            else {
                const c = mctx();
                if (c) { c.font = fontString(size, opts.fallbackFont); w += c.measureText(t.src).width; }
                else w += size * 0.5;
            }
        }
        return w;
    }

    // ---------------- inline Zeawend inside other text ----------------
    // Zeawend.inline('zeawend') wraps text in two private-use characters. Any p5
    // text() / textWidth() call, in any font, draws the wrapped part in glyphs and
    // the rest as usual: 'Picked up ' + Zeawend.inline('zeawend') + ' x3'.

    const OPEN = '', CLOSE = '';
    const inline = (text) => OPEN + String(text == null ? '' : text) + CLOSE;
    const hasInline = (s) => typeof s === 'string' && (s.includes(OPEN) || s.includes(CLOSE));
    function unmark(s) { return String(s == null ? '' : s).split(OPEN).join('').split(CLOSE).join(''); }
    /** [{ text, zeawend }]. A piece cut off by wrapping (an open with no close, or the reverse) still counts. */
    function pieces(s) {
        s = String(s);
        const out = [];
        let i = 0, inside = s.indexOf(CLOSE) !== -1 && (s.indexOf(OPEN) === -1 || s.indexOf(CLOSE) < s.indexOf(OPEN));
        while (i < s.length) {
            const end = s.indexOf(inside ? CLOSE : OPEN, i);
            const stop = end === -1 ? s.length : end;
            if (stop > i) out.push({ text: s.slice(i, stop), zeawend: inside });
            i = stop + 1;
            inside = !inside;
        }
        return out;
    }
    /** The text with every inline part replaced by its reading (for search boxes, logs, the DOM). */
    function plain(s, lang = 'latin') {
        return pieces(s).map(p => (p.zeawend ? read(p.text, lang) : p.text)).join('');
    }

    /**
     * Draws `text` (one line) on a 2D context.
     * opts: size (16), color (ctx.fillStyle), weight (stroke width in units, 8),
     *       align 'left' | 'center' | 'right', baseline 'alphabetic' | 'top' |
     *       'middle' | 'bottom' (as the canvas names them), fallbackFont.
     * Returns the drawn width.
     */
    function draw(ctx, text, x, y, opts = {}) {
        const size = opts.size || 16;
        const k = size * M.em / 100;
        const width = measure(text, size, opts);
        const color = opts.color || ctx.fillStyle;
        const align = opts.align || 'left';
        const base = opts.baseline || 'alphabetic';
        if (align === 'center') x -= width / 2;
        else if (align === 'right' || align === 'end') x -= width;
        let top;   // y of the glyph box top
        if (base === 'top' || base === 'hanging') top = y + size * 0.1;
        else if (base === 'middle') top = y - 50 * k;
        else if (base === 'bottom' || base === 'ideographic') top = y - size * 0.12 - 100 * k;
        else top = y - 100 * k;

        ctx.save();
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        let cx = x + M.gap * k / 2;
        for (const t of parse(unmark(text))) {
            if (t.type === 'space') { cx += (M.space + M.gap) * k; continue; }
            if (t.type === 'raw') {
                ctx.save();
                ctx.font = fontString(size, opts.fallbackFont);
                ctx.textAlign = 'left';
                ctx.textBaseline = 'alphabetic';
                ctx.fillText(t.src, cx, top + 100 * k);
                cx += ctx.measureText(t.src).width + M.gap * k;
                ctx.restore();
                continue;
            }
            const g = GLYPHS[t.id];
            ctx.save();
            ctx.translate(cx, top);
            ctx.scale(k, k);
            ctx.lineWidth = opts.weight || M.weight;
            for (const p of pathsOf(t.id)) if (p) ctx.stroke(p);
            for (const [dx, dy] of g.dots || []) {
                ctx.beginPath();
                ctx.arc(dx, dy, M.dot, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
            cx += (g.w + M.gap) * k;
        }
        ctx.restore();
        return width;
    }

    function isFont(font) {
        if (!font) return false;
        const name = typeof font === 'string' ? font : (font.name || font.family || '');
        return String(name).replace(/["']/g, '').trim().toLowerCase() === 'zeawend';
    }

    /**
     * Draws a text object { text, font, size, color, align, baseline, weight }.
     * With font 'zeawend' it is drawn in glyphs (or as its reading when
     * Zeawend.showReading is on); any other font is drawn with fillText.
     */
    function render(ctx, obj, x = 0, y = 0) {
        const size = obj.size || 16;
        if (isFont(obj.font) && !api.showReading) return draw(ctx, obj.text, x, y, obj);
        const str = isFont(obj.font) ? read(obj.text, api.readingLanguage) : String(obj.text);
        const family = isFont(obj.font) ? api.fallbackFont : (obj.font || api.fallbackFont);
        ctx.save();
        ctx.font = fontString(size, family);
        if (obj.color) ctx.fillStyle = obj.color;
        ctx.textAlign = obj.align || 'left';
        ctx.textBaseline = obj.baseline || 'alphabetic';
        ctx.fillText(str, x, y);
        const w = ctx.measureText(str).width;
        ctx.restore();
        return w;
    }

    // ---------------- p5 hook ----------------
    // textFont('zeawend') makes p5's text() / textWidth() use the glyphs, so
    // every engine label (format.text.font = 'zeawend') works without changes.

    function hookP5() {
        if (typeof p5 === 'undefined' || !p5.Renderer2D || p5.Renderer2D.prototype._zeawend) return false;
        const R = p5.Renderer2D.prototype;
        const renderText = R._renderText, textWidth = R.textWidth;
        R._zeawend = true;
        // The font for readings: the current one, or fallbackFont in place of 'zeawend'.
        const plainFont = (ctx) => ctx.font.replace(/("?)zeawend\1\s*$/i, api.fallbackFont);
        /** A line split into the parts this hook draws: { text, zeawend } (readings already made in showReading). */
        const partsOf = (r, line) => {
            const all = isFont(r._textFont) ? [{ text: unmark(line), zeawend: true }] : pieces(line);
            return api.showReading ? all.map(q => ({ text: q.zeawend ? read(q.text, api.readingLanguage) : q.text, zeawend: false })) : all;
        };
        const widthOf = (r, parts) => {
            const ctx = r.drawingContext, font = ctx.font;
            ctx.font = plainFont(ctx);
            let w = 0;
            for (const q of parts) w += q.zeawend ? measure(q.text, r._textSize) : ctx.measureText(q.text).width;
            ctx.font = font;
            return w;
        };
        R._renderText = function (p, line, x, y, maxY, minY) {
            if (!isFont(this._textFont) && !hasInline(line)) return renderText.apply(this, arguments);
            if (y < minY || y >= maxY) return;
            if (this._clipping) return p;
            const ctx = this.drawingContext, parts = partsOf(this, line);
            const align = ctx.textAlign, total = widthOf(this, parts);
            let cx = align === 'center' ? x - total / 2 : (align === 'right' || align === 'end') ? x - total : x;
            if (this._doFill && !this._fillSet) this._setFill('#000000');
            const stroke = this._doStroke && this._strokeSet;
            ctx.save();
            ctx.font = plainFont(ctx);
            ctx.textAlign = 'left';
            for (const q of parts) {
                if (q.zeawend) {
                    if (this._doFill) draw(ctx, q.text, cx, y, { size: this._textSize, color: ctx.fillStyle, baseline: ctx.textBaseline });
                    cx += measure(q.text, this._textSize);
                } else {
                    if (stroke) ctx.strokeText(q.text, cx, y);
                    if (this._doFill) ctx.fillText(q.text, cx, y);
                    cx += ctx.measureText(q.text).width;
                }
            }
            ctx.restore();
            return p;
        };
        R.textWidth = function (s) {
            if (!isFont(this._textFont) && !hasInline(s)) return textWidth.apply(this, arguments);
            return widthOf(this, partsOf(this, s));
        };
        return true;
    }

    const api = {
        GLYPHS, LETTERS, COMBOS, metrics: M,
        fallbackFont: 'sans-serif',
        /** true: text in the 'zeawend' font is shown as its reading instead of glyphs. */
        showReading: false,
        /** The reading language for showReading (null = the World's language). */
        readingLanguage: null,
        parse, read, measure, draw, render, isFont, hookP5,
        /** Marks text to be drawn in glyphs inside any other text: 'x3 ' + Zeawend.inline('zeawend'). */
        inline, hasInline, unmark, pieces,
        /** Text with its inline parts turned into their reading: Zeawend.plain(name, 'japanese'). */
        plain,
        /** Replaces how a glyph is written while running: setGlyph('ea', { w, strokes, dots }). */
        setGlyph(id, spec){
            if(!GLYPHS[id]) throw new Error(`Zeawend.setGlyph: no glyph "${id}" (ids: ${Object.keys(GLYPHS).join(', ')})`);
            GLYPHS[id] = { w: spec.w || GLYPHS[id].w, strokes: [...(spec.strokes || [])], dots: (spec.dots || []).map(d => [...d]) };
            delete paths[id];
        },
        ring,
        /** Rebuilds the spelling index after LETTERS / COMBOS are changed. */
        reindex() { index(); for (const k in paths) delete paths[k]; },
        /** The letter entry for a Latin spelling or id: Zeawend.letter('ea'). */
        letter(s) { const t = parse(s)[0]; return t && t.type === 'glyph' ? BY_ID[t.id] : BY_ID[s] || null; },
        /** Every letter id in manuscript order. */
        ids() { return LETTERS.map(L => L.id); },
    };

    hookP5();
    return api;
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Zeawend;
