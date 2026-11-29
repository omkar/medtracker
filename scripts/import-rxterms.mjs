#!/usr/bin/env node
/**
 * Generate the RxTerms-backed medication catalog (docs/PLAN.md §7.4).
 *
 * Inputs (both free, no API key or license sign-in):
 *   - NLM RxTerms monthly release, https://lhncbc.nlm.nih.gov/MOR/RxTerms/
 *     (RxTermsYYYYMM.txt and RxTermsIngredientsYYYYMM.txt from the zip)
 *   - openFDA NDC directory, https://open.fda.gov/apis/drug/ndc/ (CC0)
 *     (drug-ndc-0001-of-0001.json from the bulk download) — used only to tell
 *     OTC-only actives from prescription ones and to rank common drugs first.
 *
 * Usage:
 *   node scripts/import-rxterms.mjs <RxTerms.txt> <RxTermsIngredients.txt> <drug-ndc.json>
 *
 * Writes src/lib/normalize/rxtermsCatalog.generated.ts. Single-ingredient
 * products are kept. Oral pills carry the release profile RxTerms states
 * (standard / XR / DR); oral liquids are the liquid bucket; every other route
 * (injectables, patches, inhalers, topicals, eye drops, chewables, …) is kept
 * "as labeled" under the standard bucket with its own consumer form word, so
 * the release question is never asked of a product it does not apply to
 * (docs/CLINICAL_DATA.md). Re-run monthly after a new RxTerms release.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";

const [rxtermsPath, ingredientsPath, ndcPath] = process.argv.slice(2);
if (!rxtermsPath || !ingredientsPath || !ndcPath) {
  console.error("usage: node scripts/import-rxterms.mjs <RxTerms.txt> <RxTermsIngredients.txt> <drug-ndc.json>");
  process.exit(1);
}

function readPipeTable(path) {
  const [header, ...lines] = readFileSync(path, "utf8").split(/\r?\n/u).filter(Boolean);
  const columns = header.split("|");
  return lines.map((line) => {
    const cells = line.split("|");
    return Object.fromEntries(columns.map((column, i) => [column, cells[i] ?? ""]));
  });
}

const rows = readPipeTable(rxtermsPath).filter((row) => !row.SUPPRESS_FOR && row.IS_RETIRED !== "Y");

const ingredientsByRxcui = new Map();
for (const row of readPipeTable(ingredientsPath)) {
  const list = ingredientsByRxcui.get(row.RXCUI) ?? [];
  list.push(row.INGREDIENT.toLowerCase());
  ingredientsByRxcui.set(row.RXCUI, list);
}

/**
 * Consumer form word for a non-oral-pill RxTerms route + dose form, or null to
 * skip the row. Words are what a person would call the thing in their hand.
 */
function nonOralForm(route, form) {
  const f = form.replace(/ [\d.]+ ml$/u, "").replace(/^[\d., ]+MG(, [\d.]+ MG)* Dose /u, "");
  switch (route) {
    case "Injectable":
      if (/Auto-Injector|Pen Injector/u.test(f)) return "pen";
      if (f === "Prefilled Syringe") return "prefilled syringe";
      if (f === "Cartridge") return "cartridge";
      if (f === "Injection" || f === "Sol" || f === "Susp") return "vial";
      return null;
    case "Transdermal":
      return /Patch$/u.test(f) ? "patch" : null;
    case "Topical":
      return { Cream: "cream", Ointment: "ointment", Gel: "gel", Lotion: "lotion", Sol: "topical solution", Spray: "topical spray",
        Foam: "foam", "Medicated Patch": "patch" }[f] ?? null;
    case "Chewable":
      return f === "Tab" ? "chewable tablet" : f === "Gum" ? "gum" : null;
    case "Oral Disintegrating":
      return f === "Tab" ? "dissolving tablet" : null;
    case "Sublingual":
      return f === "Tab" ? "sublingual tablet" : f === "Film" ? "sublingual film" : null;
    case "Buccal":
      return f === "Tab" ? "buccal tablet" : f === "Film" ? "buccal film" : null;
    case "Oral Lozenge":
      return "lozenge";
    case "Oral Film":
      return "oral film";
    case "Effervescent":
      return f === "Tab" ? "effervescent tablet" : null;
    case "Nasal":
      return /Spray/u.test(f) ? "nasal spray" : f === "Sol" ? "nasal solution" : null;
    case "Inhalant":
      if (/^(MDI|DPI)\b/u.test(f)) return "inhaler";
      if (f === "Sol") return "nebulizer solution";
      if (f === "Pwdr") return "inhaler";
      return null;
    case "Ophthalmic":
      return f === "Sol" || f === "Susp" ? "eye drops" : f === "Ointment" ? "eye ointment" : f === "Gel" ? "eye gel" : null;
    case "Otic":
      return f === "Sol" || f === "Susp" ? "ear drops" : null;
    case "Rectal":
      return f === "Suppository" ? "suppository" : f === "Cream" ? "rectal cream" : null;
    case "Vaginal":
      return { Cream: "vaginal cream", Insert: "vaginal insert", Tab: "vaginal insert", Gel: "vaginal gel", Ring: "vaginal ring" }[f] ?? null;
    default:
      return null;
  }
}

/** RxTerms dose form → [release bucket, form word], or null for no variant. */
function variantOf(row) {
  const form = row.NEW_DOSE_FORM;
  if (row.ROUTE === "Oral Pill") {
    const word = /\bTab$/u.test(form) ? "tablet" : /\bCap$/u.test(form) ? "capsule" : null;
    if (!word) return null;
    if (/\bXR\b/u.test(form)) return ["extended_release", word];
    if (/\bDR\b/u.test(form)) return ["delayed_release", word];
    return ["standard", word];
  }
  if (row.ROUTE === "Oral Liquid") {
    if (form === "Sol") return ["liquid", "oral solution"];
    if (form === "Susp") return ["liquid", "oral suspension"];
    return null;
  }
  const word = nonOralForm(row.ROUTE, form);
  return word ? ["standard", word] : null;
}

const UNIT = { mg: "mg", mcg: "mcg", g: "g", meq: "mEq" };

/**
 * RxTerms strength text, tidied for display: "1,000 mg", "5 mg/5 mL". A
 * fraction of a milligram reads as labels print it: "0.05 mg" → "50 mcg".
 */
function strengthText(value) {
  const text = value.trim().replace(/\s+/gu, " ").replace(/ml\b/gu, "mL").replace(/\bmeq\b/gu, "mEq");
  return text.replace(/^0\.(\d+) mg\b/u, (_, frac) => `${Number(`0.${frac}`) * 1000} mcg`);
}

/**
 * Strength for one row. A device with a stated fill (pen, prefilled syringe,
 * cartridge) uses the per-device amount RxTerms prints in its prescribable
 * name, "tirzepatide 2.5 MG in 0.5 ML Auto-Injector" → "2.5 mg in 0.5 mL";
 * everything else keeps the RxTerms strength text.
 */
function rowStrength(row, form) {
  // Injected products read as the label does ("2.5 mg in 0.5 mL"), from the
  // prescribable name; a bare concentration is kept only when PSN has none.
  if (["pen", "prefilled syringe", "cartridge", "vial"].includes(form)) {
    const match = /\b([\d,]*\.?\d+) (MG|MCG|G|MEQ) in ([\d.]+) ML\b/iu.exec(row.PSN);
    if (match) return `${match[1]} ${UNIT[match[2].toLowerCase()]} in ${match[3]} mL`;
    return form === "vial" ? strengthText(row.STRENGTH) || null : null;
  }
  return strengthText(row.STRENGTH) || null;
}

/** generic → { scds, brands, buckets: Map<bucket, Map<form, count>>, units, products } */
const entries = new Map();
for (const row of rows) {
  if (row.TTY !== "SCD") continue;
  const ingredients = ingredientsByRxcui.get(row.RXCUI) ?? [];
  if (ingredients.length !== 1) continue;
  const variant = variantOf(row);
  if (!variant) continue;
  const generic = ingredients[0];
  const entry = entries.get(generic) ?? { scds: new Set(), brands: new Set(), buckets: new Map(), units: new Map(), products: new Map() };
  entry.scds.add(row.RXCUI);
  const forms = entry.buckets.get(variant[0]) ?? new Map();
  forms.set(variant[1], (forms.get(variant[1]) ?? 0) + 1);
  entry.buckets.set(variant[0], forms);
  const strength = rowStrength(row, variant[1]);
  if (strength) entry.products.set(`${variant[0]}|${variant[1]}|${strength}`, [variant[0], variant[1], strength]);
  const oralPill = row.ROUTE === "Oral Pill";
  const unit = UNIT[row.STRENGTH.replace(/[\d.,\s-]/gu, "").toLowerCase()];
  if (unit && oralPill) entry.units.set(unit, (entry.units.get(unit) ?? 0) + 1);
  entries.set(generic, entry);
}

const genericByScd = new Map();
for (const [generic, entry] of entries) for (const scd of entry.scds) genericByScd.set(scd, generic);
const rxcuisByGeneric = new Map([...entries].map(([generic, entry]) => [generic, new Set(entry.scds)]));
for (const row of rows) {
  if (row.TTY !== "SBD") continue;
  const generic = genericByScd.get(row.GENERIC_RXCUI);
  if (!generic) continue;
  rxcuisByGeneric.get(generic).add(row.RXCUI);
  const brand = row.BRAND_NAME.toLowerCase().trim();
  if (brand && brand !== generic) entries.get(generic).brands.add(brand);
}

// openFDA: count listings per generic, split by prescription and OTC.
const generic_of_rxcui = new Map();
for (const [generic, rxcuis] of rxcuisByGeneric) for (const rxcui of rxcuis) generic_of_rxcui.set(rxcui, generic);
const listings = new Map();
const rxListings = new Map();
const otcListings = new Map();
const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
for (const product of JSON.parse(readFileSync(ndcPath, "utf8")).results) {
  const generics = new Set((product.openfda?.rxcui ?? []).map((rxcui) => generic_of_rxcui.get(rxcui)).filter(Boolean));
  for (const generic of generics) {
    bump(listings, generic);
    if (product.product_type === "HUMAN PRESCRIPTION DRUG") bump(rxListings, generic);
    if (product.product_type === "HUMAN OTC DRUG") bump(otcListings, generic);
  }
}

/**
 * Vitamins, minerals and other nutrients sold as dietary supplements. The NDC
 * directory lists only the few prescription-strength versions of these (so
 * they would otherwise read as prescription drugs), so they are supplements
 * unless the generic is a prescription-only salt. The person can still change
 * the type.
 */
const NUTRIENT_RE = /^(vitamin\b|cholecalciferol|ergocalciferol|ascorbic acid|biotin|niacin(amide)?$|thiamine|riboflavin|pyridoxine|cyanocobalamin|methylcobalamin|folic acid|folate|melatonin|coenzyme q10|omega-3|fish oil|glucosamine|chondroitin|(magnesium|calcium|zinc|iron|ferrous|potassium|selenium|chromium|manganese|copper|iodine|boron)\b)/u;
const PRESCRIPTION_NUTRIENTS = new Set(["potassium chloride", "potassium citrate", "potassium phosphate", "calcium acetate", "omega-3 acid ethyl esters (usp)"]);

const BUCKET_ORDER = ["standard", "extended_release", "delayed_release", "liquid"];
const ORAL_PILL = new Set(["tablet", "capsule"]);
/** Devices a person is most likely to hold, before rarer presentations. */
const FORM_PRIORITY = ["pen", "prefilled syringe", "vial", "patch", "inhaler", "nasal spray", "eye drops"];
const formPriority = (form) => { const i = FORM_PRIORITY.indexOf(form); return i === -1 ? FORM_PRIORITY.length : i; };
const out = [...entries]
  .map(([generic, entry]) => {
    const variants = [];
    for (const bucket of BUCKET_ORDER) {
      const forms = entry.buckets.get(bucket);
      if (!forms) continue;
      if (bucket === "liquid") {
        variants.push([bucket, forms.size === 1 ? [...forms.keys()][0] : "oral liquid"]);
        continue;
      }
      // Tablets and capsules merge into one bucket row; every other form is
      // its own row, most-listed first.
      const pills = [...forms.keys()].filter((form) => ORAL_PILL.has(form)).sort();
      if (pills.length === 1) variants.push([bucket, pills[0]]);
      else if (pills.length > 1) variants.push([bucket, "tablet or capsule"]);
      const others = [...forms].filter(([form]) => !ORAL_PILL.has(form))
        .sort((a, b) => formPriority(a[0]) - formPriority(b[0]) || b[1] - a[1] || a[0].localeCompare(b[0]));
      for (const [form] of others) variants.push([bucket, form]);
    }
    const unit = [...entry.units].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "mg";
    const rx = rxListings.get(generic) ?? 0;
    const otc = otcListings.get(generic) ?? 0;
    // OTC when most listings are OTC (repackagers list some OTC actives as
    // prescription); nutrients are supplements; the curated registry overrides
    // this at load time.
    let kind = otc > rx ? "otc_drug" : "rx";
    if (NUTRIENT_RE.test(generic) && !PRESCRIPTION_NUTRIENTS.has(generic)) kind = "supplement";
    // Every strength RxTerms lists, per release and form, for one-tap entry.
    const amount = (text) => Number(text.replace(/,/gu, "").match(/[\d.]+/u)?.[0] ?? 0);
    const formOrder = variants.map(([, form]) => form);
    const formRank = (form) => { const i = formOrder.indexOf(form); return i === -1 ? formOrder.indexOf("tablet or capsule") : i; };
    // A vial listed as the label reads ("2.5 mg in 0.5 mL") makes the bare
    // concentration rows for that drug ("4.17 mg/mL" bulk solutions) noise.
    const labelled = new Set([...entry.products.values()].filter(([, form, strength]) => form === "vial" && / in /u.test(strength)).map(([bucket]) => bucket));
    const products = [...entry.products.values()].filter(([bucket, form, strength]) => !(form === "vial" && labelled.has(bucket) && !/ in /u.test(strength))).sort((a, b) =>
      BUCKET_ORDER.indexOf(a[0]) - BUCKET_ORDER.indexOf(b[0]) || formRank(a[1]) - formRank(b[1]) || a[1].localeCompare(b[1]) || amount(a[2]) - amount(b[2]));
    return { generic, aliases: [...entry.brands].sort(), kind, unit, variants, products, rank: listings.get(generic) ?? 0 };
  })
  .sort((a, b) => b.rank - a.rank || a.generic.localeCompare(b.generic));

const source = basename(rxtermsPath).replace(/\.txt$/u, "");
const lines = out.map(({ generic, aliases, kind, unit, variants, products }) =>
  `  ${JSON.stringify([generic, aliases, kind, unit, variants, products])},`);
writeFileSync(
  new URL("../src/lib/normalize/rxtermsCatalog.generated.ts", import.meta.url),
  `// Generated by scripts/import-rxterms.mjs from ${source}. Do not edit by hand.
import type { RxTermsRow } from "./catalog";

export const RXTERMS_SOURCE = ${JSON.stringify(source)};

export const rxtermsRows: RxTermsRow[] = [
${lines.join("\n")}
];
`,
);
console.log(`${out.length} medications written from ${source}`);
