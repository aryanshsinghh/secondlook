/**
 * Small, dependency-free text utilities for lexical matching: tokenising,
 * light stemming and TF-IDF cosine similarity.
 *
 * This is deliberately simple. It gives a strong, explainable baseline that
 * works with zero API keys; the optional LLM re-ranker adds semantic judgement
 * on top (see ./llm.ts).
 */

const STOPWORDS = new Set(
  `a about above after again against all also am an and any are as at be because been before being below between both
  but by can cannot could did do does doing don down during each few for from further had has have having he her here
  hers him his how i if in into is it its just me more most my no nor not now of off on once only or other our out over
  own same she should so some such than that the their them then there these they this those through to too under until
  up very was we were what when where which while who whom why will with would you your yours
  get got make made need needs want wants help helps please like using use used really thing things something
  trying tried try know dont im ive able way lot bit actually currently etc`.split(/\s+/),
);

/** Tokens that should survive punctuation stripping. */
const PROTECTED: [RegExp, string][] = [
  [/\bc\+\+/g, "cplusplus"],
  [/\bc#/g, "csharp"],
  [/\.net\b/g, "dotnet"],
  [/\bnode\.js\b/g, "nodejs"],
  [/\bnext\.js\b/g, "nextjs"],
  [/\breact\.js\b/g, "react"],
  [/\bvue\.js\b/g, "vue"],
  [/\bm&a\b/g, "mergersacquisitions"],
  [/\bp&l\b/g, "profitloss"],
  [/\bfp&a\b/g, "fpanda"],
  [/\ba\/b\b/g, "abtest"],
  [/\bci\/cd\b/g, "cicd"],
  [/\bui\/ux\b/g, "ui ux"],
  [/\b3[- ]statement\b/g, "three statement"],
];

/** Replacement tokens above must not be stemmed ("nextjs" is not a plural). */
const PROTECTED_TOKENS = new Set(PROTECTED.flatMap(([, replacement]) => replacement.split(" ")));

/** A very small suffix stripper – enough to fold plurals and -ing/-ed forms. */
export function stem(word: string): string {
  if (word.length <= 3) return word;
  if (word.endsWith("ies") && word.length > 4) return `${word.slice(0, -3)}y`;
  if (word.endsWith("sses")) return word.slice(0, -2);
  if (word.endsWith("s") && !/(ss|us|is)$/.test(word)) word = word.slice(0, -1);
  if (word.endsWith("ling") && word.length > 6 && word[word.length - 5] === "l") return word.slice(0, -4); // modelling → model
  if (word.endsWith("ing") && word.length > 5) {
    const base = word.slice(0, -3);
    return base.length > 2 && base[base.length - 1] === base[base.length - 2] ? base.slice(0, -1) : base;
  }
  if (word.endsWith("ed") && word.length > 4) {
    const base = word.slice(0, -2);
    return base.length > 2 && base[base.length - 1] === base[base.length - 2] ? base.slice(0, -1) : base;
  }
  return word;
}

/** Lower-cased, stop-word-filtered, stemmed word tokens. */
export function tokenize(text: string): string[] {
  let t = text.toLowerCase();
  for (const [pattern, replacement] of PROTECTED) t = t.replace(pattern, replacement);
  const out: string[] = [];
  for (const raw of t.split(/[^a-z0-9]+/)) {
    if (raw.length < 2 || STOPWORDS.has(raw)) continue;
    if (/^\d+$/.test(raw) && raw.length < 3) continue;
    out.push(PROTECTED_TOKENS.has(raw) ? raw : stem(raw));
  }
  return out;
}

/** Unigrams plus adjacent bigrams ("cash_flow"), which capture phrases. */
export function terms(text: string): string[] {
  const words = tokenize(text);
  const out = [...words];
  for (let i = 0; i < words.length - 1; i++) out.push(`${words[i]}_${words[i + 1]}`);
  return out;
}

export type SparseVector = Map<string, number>;

export interface Corpus {
  /** Number of documents. */
  size: number;
  /** Document frequency per term. */
  df: Map<string, number>;
}

export function buildCorpus(documents: string[][]): Corpus {
  const df = new Map<string, number>();
  for (const doc of documents) {
    for (const term of new Set(doc)) df.set(term, (df.get(term) ?? 0) + 1);
  }
  return { size: documents.length, df };
}

/** Smoothed inverse document frequency; unseen terms get the maximum weight. */
export function idf(corpus: Corpus, term: string): number {
  return Math.log((corpus.size + 1) / ((corpus.df.get(term) ?? 0) + 1)) + 1;
}

/** Sub-linear TF × IDF, L2-normalised. */
export function vectorize(docTerms: string[], corpus: Corpus): SparseVector {
  const tf = new Map<string, number>();
  for (const term of docTerms) tf.set(term, (tf.get(term) ?? 0) + 1);
  const vec: SparseVector = new Map();
  let norm = 0;
  for (const [term, count] of tf) {
    const w = (1 + Math.log(count)) * idf(corpus, term);
    vec.set(term, w);
    norm += w * w;
  }
  norm = Math.sqrt(norm);
  if (norm > 0) for (const [term, w] of vec) vec.set(term, w / norm);
  return vec;
}

export function cosine(a: SparseVector, b: SparseVector): number {
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [term, w] of small) {
    const other = large.get(term);
    if (other !== undefined) dot += w * other;
  }
  return Math.max(0, Math.min(1, dot));
}

/** The terms contributing most to the similarity of two vectors. */
export function topSharedTerms(a: SparseVector, b: SparseVector, limit = 5): string[] {
  const shared: [string, number][] = [];
  for (const [term, w] of a) {
    const other = b.get(term);
    if (other !== undefined && !term.includes("_")) shared.push([term, w * other]);
  }
  return shared
    .sort((x, y) => y[1] - x[1])
    .slice(0, limit)
    .map(([term]) => term);
}

export function firstSentence(text: string, maxLength = 180): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "";
  const match = clean.match(/^(.+?[.!?])(\s|$)/);
  const sentence = match ? match[1] : clean;
  return sentence.length > maxLength ? `${sentence.slice(0, maxLength - 1).trimEnd()}…` : sentence;
}

export function truncate(text: string, maxLength: number): string {
  const clean = text.trim();
  return clean.length > maxLength ? `${clean.slice(0, maxLength - 1).trimEnd()}…` : clean;
}

export function joinList(items: string[], conjunction = "and"): string {
  if (items.length <= 1) return items.join("");
  if (items.length === 2) return `${items[0]} ${conjunction} ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, ${conjunction} ${items[items.length - 1]}`;
}
