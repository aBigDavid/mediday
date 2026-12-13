// Medicine-label recognition.
//
// Provider abstraction: `recognizeLabel(imageBytes)` is the only entry point
// the API uses. Today it runs Amazon Rekognition DetectText (works in this
// account/region) plus a deterministic label parser below. When Amazon
// Bedrock becomes available for the account, swap the body of
// recognizeLabel() for a vision-model call that returns the same shape —
// the API contract and frontend do not change.
//
// Privacy: the image is processed in memory and never stored or logged.

import {
  RekognitionClient,
  DetectTextCommand,
} from "@aws-sdk/client-rekognition";

const REGION = process.env.REKOGNITION_REGION || process.env.AWS_REGION || "us-east-2";
let client = null;

async function detectTextLines(imageBytes) {
  client ??= new RekognitionClient({ region: REGION });
  const out = await client.send(
    new DetectTextCommand({ Image: { Bytes: imageBytes } }),
  );
  return (out.TextDetections || [])
    .filter((t) => t.Type === "LINE" && t.DetectedText)
    .sort((a, b) => (a.Geometry?.BoundingBox?.Top ?? 0) - (b.Geometry?.BoundingBox?.Top ?? 0))
    .map((t) => ({ text: t.DetectedText.trim(), confidence: (t.Confidence ?? 0) / 100 }));
}

export async function recognizeLabel(imageBytes) {
  const lines = await detectTextLines(imageBytes);
  return parseLabel(lines);
}

// ---- Label parser -------------------------------------------------------
// Turns OCR lines from a pharmacy label / medicine box into a draft med:
// { name, dose, times: ["HH:MM"], note, confidence, rawLines }

const STRENGTH_RE =
  /(\d+(?:\.\d+)?)\s*(mg|mcg|µg|g|ml|iu|units?|%)(?![A-Za-z])/i;
const FORM_RE =
  /\b(tablets?|capsules?|caplets?|pills?|drops?|puffs?|sprays?|patch(?:es)?|sachets?|ampoules?|vials?)\b/i;
// Lines that are never the medicine name.
const NOISE_RE =
  /\b(rx|refills?|qty|quantity|exp|expiry|expires|lot|batch|pharmacy|pharmacist|doctor|dr\.|patient|name:|address|tel|phone|keep out|store|storage|warning|caution|shake|discard|mfg|manufactured|distributed|ndc|barcode|take|directions?|dosage|instructions?)\b/i;

function titleCase(s) {
  return s
    .toLowerCase()
    .replace(/(^|[\s\-/])([a-z])/g, (_, p, c) => p + c.toUpperCase())
    .trim();
}

function extractNameDose(lines) {
  // Best candidate: a line carrying a strength, e.g. "Lisinopril 10 mg",
  // "Metformin 500mg tablets", "AMLODIPINE 5MG TAB".
  let best = null;
  for (const { text, confidence } of lines) {
    const m = text.match(STRENGTH_RE);
    if (!m) continue;
    const before = text.slice(0, m.index).replace(/[^A-Za-zÀ-ÿ0-9'’\-\/ ]/g, " ").trim();
    // Name is the last 1-3 word chunk before the strength (keeps "Vitamin D3").
    const words = before
      .split(/\s+/)
      .filter((w) => /[A-Za-z]{2,}/.test(w) || /^[A-Za-z]\d{1,2}$/.test(w));
    if (!words.length) continue;
    const nameWords = words.slice(-3).filter((w) => !/^(tab|tabs|cap|caps)$/i.test(w));
    if (!nameWords.length) continue;
    const score = confidence + (NOISE_RE.test(text) ? -0.5 : 0);
    if (!best || score > best.score) {
      best = {
        score,
        name: titleCase(nameWords.join(" ")),
        strength: `${m[1]} ${m[2].toLowerCase().replace("units", "unit")}`,
        line: text,
      };
    }
  }
  if (best) return best;
  // Fallback: first plausible alphabetic line that is not label noise.
  for (const { text } of lines) {
    if (NOISE_RE.test(text)) continue;
    const words = text.replace(/[^A-Za-zÀ-ÿ'’\-\/ ]/g, " ").trim().split(/\s+/).filter((w) => w.length >= 3);
    if (words.length >= 1 && words.length <= 4) {
      return { name: titleCase(words.slice(0, 3).join(" ")), strength: "", line: text, score: 0.3 };
    }
  }
  return { name: "", strength: "", line: "", score: 0 };
}

function extractQuantityDose(text) {
  // "Take 1 tablet", "Take two capsules", "1 tab", "2 drops in each eye"
  const numWords = { one: 1, two: 2, three: 3, four: 4, half: "½" };
  const m = text.match(
    /\b(?:take|use|apply|instill|inhale)?\s*(\d+(?:\.\d+)?|one|two|three|four|half)\s*(tablets?|capsules?|caplets?|pills?|drops?|puffs?|sprays?|patch(?:es)?|sachets?|ml|teaspoons?|tablespoons?)\b/i,
  );
  if (!m) return "";
  const qty = numWords[m[1].toLowerCase()] ?? m[1];
  let form = m[2].toLowerCase();
  if (qty === 1 || qty === "1") form = form.replace(/s$/, "").replace("patche", "patch");
  else if (!form.endsWith("s") && form !== "ml") form += "s";
  return `${qty} ${form}`;
}

function extractTimes(text) {
  const t = ` ${text.toLowerCase().replace(/\s+/g, " ")} `;
  const times = new Set();
  const add = (...ts) => ts.forEach((x) => times.add(x));

  // Explicit clock times on the label win: "8:00 am", "20:00".
  for (const m of t.matchAll(/\b(\d{1,2}):(\d{2})\s*(am|pm)?\b/g)) {
    let h = Number(m[1]);
    const min = m[2];
    if (m[3] === "pm" && h < 12) h += 12;
    if (m[3] === "am" && h === 12) h = 0;
    if (h <= 23) add(`${String(h).padStart(2, "0")}:${min}`);
  }
  if (times.size) return [...times].sort();

  const bedtime = /\b(at bedtime|before bed|at night|nightly|every night|hs\b)/.test(t);
  const morning = /\b(in the morning|every morning|each morning|am\b|q\.?a\.?m\.?)/.test(t);
  const breakfast = /\b(with breakfast|before breakfast|after breakfast)\b/.test(t);
  const lunch = /\b(with lunch|before lunch|after lunch|midday|noon)\b/.test(t);
  const dinner = /\b(with dinner|before dinner|after dinner|in the evening|the evening|every evening|with (the )?evening meal)\b/.test(t);

  // Day-part anchors the label actually names.
  const anchors = new Set();
  if (breakfast || morning) anchors.add("08:00");
  if (lunch) anchors.add("12:30");
  if (dinner) anchors.add("18:00");
  if (bedtime) anchors.add("21:30");

  let freq = 0;
  if (/\b(three times|3 times|thrice|tid\b|t\.i\.d\.)/.test(t)) { freq = 3; add("08:00", "14:00", "20:00"); }
  else if (/\b(twice|2 times|bid\b|b\.i\.d\.|two times)/.test(t)) { freq = 2; add("08:00", "20:00"); }
  else if (/\b(four times|4 times|qid\b|q\.i\.d\.)/.test(t)) { freq = 4; add("08:00", "12:00", "16:00", "20:00"); }
  else if (/\b(every (\d+) hours?)\b/.test(t)) {
    const h = Number(t.match(/every (\d+) hours?/)[1]);
    if (h >= 4 && h <= 12) for (let x = 8; x < 24; x += h) add(`${String(x).padStart(2, "0")}:00`);
  }

  // Named anchors win over generic frequency times when they cover the
  // stated frequency ("twice daily, morning and evening" -> 08:00 + 18:00).
  if (freq && anchors.size >= freq) return [...anchors].sort();
  anchors.forEach((x) => times.add(x));
  if (freq && times.size > freq && anchors.size) {
    for (const generic of ["20:00", "14:00", "16:00", "12:00"]) {
      if (times.size <= freq) break;
      if (!anchors.has(generic)) times.delete(generic);
    }
  }

  if (!times.size) {
    if (/\b(once (a day|daily)|daily|every day|each day|qd\b|q\.d\.|od\b|once)\b/.test(t)) add("08:00");
    else if (/\b(weekly|once a week)\b/.test(t)) add("08:00");
  }
  // "twice daily, morning and bedtime" -> 08:00 + 21:30 rather than 20:00.
  if (bedtime && times.has("20:00") && (morning || breakfast)) times.delete("20:00");
  return [...times].sort();
}

function extractNote(lines, usedLine) {
  const hints = [];
  const all = lines.map((l) => l.text).join(". ").replace(/\s+/g, " ");
  if (/\bwith food\b|\bwith meals?\b/i.test(all)) hints.push("Take with food");
  if (/\bon an empty stomach\b|\bbefore meals?\b/i.test(all)) hints.push("Take on an empty stomach");
  if (/\bfor blood pressure\b|\bhypertension\b/i.test(all)) hints.push("For blood pressure");
  if (/\bfor cholesterol\b/i.test(all)) hints.push("For cholesterol");
  if (/\bfor diabetes\b|\bblood sugar\b/i.test(all)) hints.push("For blood sugar");
  if (/\bdo not crush\b|\bswallow whole\b/i.test(all)) hints.push("Swallow whole, do not crush");
  if (/\bmay cause drowsiness\b/i.test(all)) hints.push("May cause drowsiness");
  if (hints.length) return hints.join(". ");
  // Otherwise surface a short directions line for the user to confirm.
  const dir = lines.find(
    (l) => l.text !== usedLine && /\b(take|use|apply)\b/i.test(l.text) && l.text.length <= 90,
  );
  return dir ? dir.text.replace(/\s+/g, " ").trim() : "";
}

export function parseLabel(lines) {
  const rawLines = lines.map((l) => l.text);
  const allText = rawLines.join("\n");
  const { name, strength, line } = extractNameDose(lines);
  const qtyDose = extractQuantityDose(allText);
  const form = allText.match(FORM_RE)?.[1]?.toLowerCase().replace(/s$/, "");
  const doseParts = [];
  if (qtyDose) doseParts.push(qtyDose);
  else if (form) doseParts.push(`1 ${form}`);
  if (strength) doseParts.push(strength);
  const times = extractTimes(allText);
  const note = extractNote(lines, line);

  let confidence = 0;
  if (name) confidence += 0.45;
  if (strength) confidence += 0.25;
  if (times.length) confidence += 0.2;
  if (qtyDose) confidence += 0.1;
  const ocrAvg = lines.length
    ? lines.reduce((s, l) => s + l.confidence, 0) / lines.length
    : 0;
  confidence = Math.min(1, confidence * (0.6 + 0.4 * ocrAvg));

  return {
    name,
    dose: doseParts.join(" · "),
    times: times.length ? times : ["08:00"],
    note,
    confidence: Math.round(confidence * 100) / 100,
    rawLines,
  };
}
