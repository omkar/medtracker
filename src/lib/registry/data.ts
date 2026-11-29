import type { SubstanceRegistryEntry, NutrientReference } from "../schemas/registry";
import type { AmountUnit } from "../schemas/enums";

/**
 * Curated substance registry seed (docs/PLAN.md §4.3).
 *
 * This is the MVP in-repo seed (~150–250 entries) covering the top Rx actives,
 * common OTC drug actives, every nutrient on a Centrum-class label, ~30 common
 * botanicals, and ~40 common excipients. It grows over time and is later backed
 * by RxNorm/DSLD behind the same interface (§7.4). User data never edits it.
 *
 * All data here is public reference knowledge (substance names, DVs, ULs, unit
 * conversions) — there is **NO PHI** (§8).
 *
 * Nutrient DV/UL values are the adult NIH Dietary Reference Intake figures.
 * Where a nutrient has no established Tolerable Upper Intake Level (UL), `ul` is
 * `null` — such a nutrient can never be promoted on dose alone (§4.2 rule 4;
 * e.g. vitamin B12).
 */

const NO_FLAGS = {
  known_interactor: false,
  narrow_therapeutic_index: false,
} as const;

type Flags = { known_interactor: boolean; narrow_therapeutic_index: boolean };

function flags(partial: Partial<Flags> = {}): Flags {
  return { ...NO_FLAGS, ...partial };
}

/** Declared active of a prescription product (§4.2 tier `rx`). */
function rx(
  normalized_name: string,
  aliases: string[] = [],
  f: Partial<Flags> = {},
): SubstanceRegistryEntry {
  return {
    normalized_name,
    aliases,
    kind: "rx_active",
    default_tier: "rx",
    flags: flags(f),
    nutrient: null,
  };
}

/** Curated OTC drug active (§4.2 rule 2 → `notable`). */
function otc(
  normalized_name: string,
  aliases: string[] = [],
  f: Partial<Flags> = {},
): SubstanceRegistryEntry {
  return {
    normalized_name,
    aliases,
    kind: "otc_drug_active",
    default_tier: "notable",
    flags: flags(f),
    nutrient: null,
  };
}

/** Botanical / non-nutrient supplement active (§4.2 rule 5 → `notable` default). */
function botanical(
  normalized_name: string,
  aliases: string[] = [],
  f: Partial<Flags> = {},
  tier: "notable" | "minor" = "notable",
): SubstanceRegistryEntry {
  return {
    normalized_name,
    aliases,
    kind: "botanical",
    default_tier: tier,
    flags: flags(f),
    nutrient: null,
  };
}

/** Curated excipient (§4.2 rule 6 → `minor`). */
function excipient(normalized_name: string, aliases: string[] = []): SubstanceRegistryEntry {
  return {
    normalized_name,
    aliases,
    kind: "excipient",
    default_tier: "minor",
    flags: NO_FLAGS,
    nutrient: null,
  };
}

/** Non-nutrient, non-botanical supplement active (omega-3s, CoQ10, melatonin…). */
function other(
  normalized_name: string,
  aliases: string[] = [],
  tier: "notable" | "routine" = "routine",
  f: Partial<Flags> = {},
): SubstanceRegistryEntry {
  return {
    normalized_name,
    aliases,
    kind: "other",
    default_tier: tier,
    flags: flags(f),
    nutrient: null,
  };
}

/** Convenience for a reference amount, or null when unestablished. */
function ref(amount: number, unit: AmountUnit): { amount: number; unit: AmountUnit } {
  return { amount, unit };
}

/**
 * Micronutrient (§4.2 rule 4 → `routine` below UL, `notable` at/above UL).
 * `dv`/`ul` are `null` when unestablished; `conversions` carry per-substance
 * IU↔mass factors used by the totals/tier engines (§5.3).
 */
function nutrient(
  normalized_name: string,
  aliases: string[],
  n: {
    dv?: { amount: number; unit: AmountUnit } | null;
    ul?: { amount: number; unit: AmountUnit } | null;
    conversions?: NutrientReference["unit_conversions"];
  },
): SubstanceRegistryEntry {
  return {
    normalized_name,
    aliases,
    kind: "nutrient",
    default_tier: "routine",
    flags: NO_FLAGS,
    nutrient: {
      dv: n.dv ?? null,
      ul: n.ul ?? null,
      unit_conversions: n.conversions ?? [],
    },
  };
}

// Vitamin D: 40 IU = 1 mcg cholecalciferol (§5.3 worked example).
const IU_TO_MCG_VIT_D = { from_unit: "IU" as AmountUnit, to_unit: "mcg" as AmountUnit, factor: 0.025 };
// Vitamin A: 1 IU retinol = 0.3 mcg RAE.
const IU_TO_MCG_VIT_A = { from_unit: "IU" as AmountUnit, to_unit: "mcg" as AmountUnit, factor: 0.3 };
// Vitamin E: 1 IU synthetic dl-alpha-tocopherol ≈ 0.45 mg; natural ≈ 0.67 mg. Use natural.
const IU_TO_MG_VIT_E = { from_unit: "IU" as AmountUnit, to_unit: "mg" as AmountUnit, factor: 0.67 };

// ---------------------------------------------------------------------------
// Prescription actives (§4.3 "top Rx actives"). NTI = narrow therapeutic index.
// ---------------------------------------------------------------------------
const rxActives: SubstanceRegistryEntry[] = [
  rx("metformin", ["metformin hydrochloride", "glucophage"]),
  rx("tirzepatide", ["mounjaro", "zepbound"]),
  rx("semaglutide", ["ozempic", "wegovy", "rybelsus"]),
  rx("liraglutide", ["victoza", "saxenda"]),
  rx("insulin glargine", ["lantus", "basaglar", "toujeo"]),
  rx("insulin aspart", ["novolog", "fiasp"]),
  rx("empagliflozin", ["jardiance"]),
  rx("dapagliflozin", ["farxiga"]),
  rx("glipizide", ["glucotrol"]),
  rx("glimepiride", ["amaryl"]),
  rx("pioglitazone", ["actos"]),
  rx("sitagliptin", ["januvia"]),
  rx("lisinopril", ["prinivil", "zestril"]),
  rx("losartan", ["cozaar"]),
  rx("valsartan", ["diovan"]),
  rx("amlodipine", ["norvasc"]),
  rx("hydrochlorothiazide", ["hctz", "microzide"]),
  rx("chlorthalidone"),
  rx("furosemide", ["lasix"]),
  rx("spironolactone", ["aldactone"], { known_interactor: true }),
  rx("metoprolol", ["lopressor", "toprol"]),
  rx("carvedilol", ["coreg"]),
  rx("propranolol", ["inderal"]),
  rx("atenolol", ["tenormin"]),
  rx("diltiazem", ["cardizem"], { known_interactor: true }),
  rx("verapamil", ["calan"], { known_interactor: true }),
  rx("amiodarone", ["pacerone", "cordarone"], {
    known_interactor: true,
    narrow_therapeutic_index: true,
  }),
  rx("digoxin", ["lanoxin"], { narrow_therapeutic_index: true }),
  rx("atorvastatin", ["lipitor"]),
  rx("rosuvastatin", ["crestor"]),
  rx("simvastatin", ["zocor"], { known_interactor: true }),
  rx("pravastatin", ["pravachol"]),
  rx("ezetimibe", ["zetia"]),
  rx("warfarin", ["coumadin", "jantoven"], {
    known_interactor: true,
    narrow_therapeutic_index: true,
  }),
  rx("apixaban", ["eliquis"], { known_interactor: true }),
  rx("rivaroxaban", ["xarelto"], { known_interactor: true }),
  rx("clopidogrel", ["plavix"], { known_interactor: true }),
  rx("levothyroxine", ["synthroid", "levoxyl"], { narrow_therapeutic_index: true }),
  rx("omeprazole rx", ["prilosec rx"]),
  rx("pantoprazole", ["protonix"]),
  rx("gabapentin", ["neurontin"]),
  rx("pregabalin", ["lyrica"]),
  rx("sertraline", ["zoloft"]),
  rx("escitalopram", ["lexapro"]),
  rx("citalopram", ["celexa"]),
  rx("fluoxetine", ["prozac"]),
  rx("duloxetine", ["cymbalta"]),
  rx("venlafaxine", ["effexor"]),
  rx("bupropion", ["wellbutrin", "zyban"]),
  rx("trazodone", ["desyrel"]),
  rx("mirtazapine", ["remeron"]),
  rx("buspirone", ["buspar"]),
  rx("alprazolam", ["xanax"]),
  rx("lorazepam", ["ativan"]),
  rx("clonazepam", ["klonopin"]),
  rx("zolpidem", ["ambien"]),
  rx("lithium", ["lithobid"], { narrow_therapeutic_index: true }),
  rx("lamotrigine", ["lamictal"], { narrow_therapeutic_index: true }),
  rx("levetiracetam", ["keppra"]),
  rx("phenytoin", ["dilantin"], {
    known_interactor: true,
    narrow_therapeutic_index: true,
  }),
  rx("carbamazepine", ["tegretol"], {
    known_interactor: true,
    narrow_therapeutic_index: true,
  }),
  rx("montelukast", ["singulair"]),
  rx("albuterol", ["proair", "ventolin"]),
  rx("fluticasone", ["flovent", "flonase rx"]),
  rx("prednisone", ["deltasone"]),
  rx("methotrexate", ["trexall"], {
    known_interactor: true,
    narrow_therapeutic_index: true,
  }),
  rx("tacrolimus", ["prograf"], {
    known_interactor: true,
    narrow_therapeutic_index: true,
  }),
  rx("allopurinol", ["zyloprim"]),
  rx("tamsulosin", ["flomax"]),
  rx("finasteride", ["proscar", "propecia"]),
  rx("minoxidil", ["loniten"]),
  rx("evolocumab", ["repatha"]),
  rx("alirocumab", ["praluent"]),
  rx("dulaglutide", ["trulicity"]),
  rx("adalimumab", ["humira"]),
  rx("etanercept", ["enbrel"]),
  rx("denosumab", ["prolia"]),
  rx("tramadol", ["ultram"], { known_interactor: true }),
  rx("hydrocodone"),
  rx("oxycodone", ["oxycontin"]),
  rx("amoxicillin", ["amoxil"]),
  rx("azithromycin", ["zithromax", "z-pak"]),
  rx("ciprofloxacin", ["cipro"], { known_interactor: true }),
  rx("doxycycline", ["vibramycin"]),
  rx("ketoconazole rx", [], { known_interactor: true }),
];

// ---------------------------------------------------------------------------
// OTC drug actives (§4.2 rule 2).
// ---------------------------------------------------------------------------
const otcActives: SubstanceRegistryEntry[] = [
  otc("acetaminophen", ["paracetamol", "tylenol"]),
  otc("ibuprofen", ["advil", "motrin"]),
  otc("naproxen", ["aleve", "naproxen sodium"]),
  otc("aspirin", ["acetylsalicylic acid", "asa", "bayer"], { known_interactor: true }),
  otc("famotidine", ["pepcid"]),
  otc("cimetidine", ["tagamet"], { known_interactor: true }),
  otc("omeprazole", ["prilosec otc"]),
  otc("esomeprazole", ["nexium"]),
  otc("lansoprazole", ["prevacid"]),
  otc("diphenhydramine", ["benadryl"]),
  otc("doxylamine", ["unisom"]),
  otc("loratadine", ["claritin"]),
  otc("cetirizine", ["zyrtec"]),
  otc("fexofenadine", ["allegra"]),
  otc("chlorpheniramine"),
  otc("dextromethorphan", ["dxm", "robitussin dm"]),
  otc("guaifenesin", ["mucinex"]),
  otc("pseudoephedrine", ["sudafed"]),
  otc("phenylephrine"),
  otc("loperamide", ["imodium"]),
  otc("bismuth subsalicylate", ["pepto-bismol"]),
  otc("bisacodyl", ["dulcolax"]),
  otc("docusate", ["colace", "docusate sodium"]),
  otc("meclizine", ["dramamine less drowsy", "bonine"]),
  otc("dimenhydrinate", ["dramamine"]),
  otc("hydrocortisone", ["cortisone"]),
  otc("miconazole"),
  otc("simethicone", ["gas-x"]),
  otc("ranitidine", ["zantac"]),
  otc("nicotine", ["nicorette"]),
];

// ---------------------------------------------------------------------------
// Nutrients — the Centrum-class micronutrient set + common extras (§4.3).
// ---------------------------------------------------------------------------
const nutrients: SubstanceRegistryEntry[] = [
  nutrient("vitamin a", ["retinol", "retinyl palmitate", "beta-carotene"], {
    dv: ref(900, "mcg"),
    ul: ref(3000, "mcg"),
    conversions: [IU_TO_MCG_VIT_A],
  }),
  nutrient("vitamin c", ["ascorbic acid"], { dv: ref(90, "mg"), ul: ref(2000, "mg") }),
  nutrient("vitamin d", ["vitamin d3", "cholecalciferol", "vitamin d2", "ergocalciferol"], {
    dv: ref(20, "mcg"),
    ul: ref(100, "mcg"),
    conversions: [IU_TO_MCG_VIT_D],
  }),
  nutrient("vitamin e", ["alpha-tocopherol", "tocopherol"], {
    dv: ref(15, "mg"),
    ul: ref(1000, "mg"),
    conversions: [IU_TO_MG_VIT_E],
  }),
  nutrient("vitamin k", ["phylloquinone", "vitamin k1", "menaquinone", "vitamin k2", "menaquinone-7", "mk-7", "mk7"], {
    dv: ref(120, "mcg"),
    ul: null,
  }),
  nutrient("thiamin", ["vitamin b1", "thiamine", "thiamine mononitrate", "thiamine hcl"], { dv: ref(1.2, "mg"), ul: null }),
  nutrient("riboflavin", ["vitamin b2"], { dv: ref(1.3, "mg"), ul: null }),
  nutrient("niacin", ["vitamin b3", "nicotinic acid", "niacinamide"], {
    dv: ref(16, "mg"),
    ul: ref(35, "mg"),
  }),
  nutrient("vitamin b6", ["pyridoxine"], { dv: ref(1.7, "mg"), ul: ref(100, "mg") }),
  nutrient("folate", ["folic acid", "vitamin b9", "folate dfe"], {
    dv: ref(400, "mcg"),
    ul: ref(1000, "mcg"),
  }),
  nutrient("vitamin b12", ["cobalamin", "cyanocobalamin", "methylcobalamin"], {
    dv: ref(2.4, "mcg"),
    ul: null,
  }),
  nutrient("biotin", ["vitamin b7"], { dv: ref(30, "mcg"), ul: null }),
  nutrient("pantothenic acid", ["vitamin b5"], { dv: ref(5, "mg"), ul: null }),
  nutrient("choline", ["choline bitartrate"], { dv: ref(550, "mg"), ul: ref(3500, "mg") }),
  nutrient("calcium", ["calcium carbonate", "calcium citrate"], {
    dv: ref(1300, "mg"),
    ul: ref(2500, "mg"),
  }),
  nutrient("iron", ["ferrous sulfate", "ferrous fumarate", "ferrous gluconate"], {
    dv: ref(18, "mg"),
    ul: ref(45, "mg"),
  }),
  nutrient("phosphorus", [], { dv: ref(1250, "mg"), ul: ref(4000, "mg") }),
  nutrient("iodine", ["potassium iodide"], { dv: ref(150, "mcg"), ul: ref(1100, "mcg") }),
  nutrient("magnesium", ["magnesium oxide", "magnesium citrate", "magnesium glycinate", "magnesium bisglycinate", "magnesium malate", "magnesium chloride"], {
    dv: ref(420, "mg"),
    // UL 350 mg applies to supplemental magnesium only (§4.2).
    ul: ref(350, "mg"),
  }),
  nutrient("zinc", ["zinc oxide", "zinc gluconate", "zinc picolinate", "zinc citrate"], { dv: ref(11, "mg"), ul: ref(40, "mg") }),
  nutrient("selenium", ["selenomethionine"], { dv: ref(55, "mcg"), ul: ref(400, "mcg") }),
  nutrient("copper", ["cupric oxide", "copper gluconate"], {
    dv: ref(0.9, "mg"),
    ul: ref(10, "mg"),
  }),
  nutrient("manganese", [], { dv: ref(2.3, "mg"), ul: ref(11, "mg") }),
  nutrient("chromium", ["chromium picolinate"], { dv: ref(35, "mcg"), ul: null }),
  nutrient("molybdenum", [], { dv: ref(45, "mcg"), ul: ref(2000, "mcg") }),
  nutrient("potassium", ["potassium chloride"], { dv: ref(4700, "mg"), ul: null }),
  nutrient("chloride", [], { dv: ref(2300, "mg"), ul: ref(3600, "mg") }),
  nutrient("sodium", [], { dv: ref(2300, "mg"), ul: null }),
  nutrient("boron", [], { dv: null, ul: ref(20, "mg") }),
  nutrient("nickel", [], { dv: null, ul: ref(1, "mg") }),
  nutrient("vanadium", [], { dv: null, ul: ref(1.8, "mg") }),
  nutrient("lutein", [], { dv: null, ul: null }),
  nutrient("zeaxanthin", [], { dv: null, ul: null }),
  nutrient("lycopene", [], { dv: null, ul: null }),
];

// ---------------------------------------------------------------------------
// Botanicals (§4.2 rule 5). ~30 common supplement botanicals.
// ---------------------------------------------------------------------------
const botanicals: SubstanceRegistryEntry[] = [
  botanical("st johns wort", ["hypericum perforatum", "st. john's wort"], {
    known_interactor: true,
  }),
  botanical("valerian", ["valerian root", "valeriana officinalis"]),
  botanical("chamomile", ["matricaria", "chamomile flower"]),
  botanical("ashwagandha", ["withania somnifera"]),
  botanical("turmeric", ["curcumin", "curcuma longa"]),
  botanical("ginkgo", ["ginkgo biloba"], { known_interactor: true }),
  botanical("panax ginseng", ["ginseng", "korean ginseng"], { known_interactor: true }),
  botanical("american ginseng", ["panax quinquefolius"], { known_interactor: true }),
  botanical("echinacea", ["echinacea purpurea"]),
  botanical("garlic", ["allium sativum", "garlic extract"], { known_interactor: true }),
  botanical("ginger", ["zingiber officinale"]),
  botanical("milk thistle", ["silymarin", "silybum marianum"]),
  botanical("saw palmetto", ["serenoa repens"]),
  botanical("green tea extract", ["camellia sinensis", "egcg"], { known_interactor: true }),
  botanical("grape seed extract", ["vitis vinifera"]),
  botanical("grapefruit extract", ["grapefruit"], { known_interactor: true }),
  botanical("goldenseal", ["hydrastis canadensis"], { known_interactor: true }),
  botanical("kava", ["kava kava", "piper methysticum"], { known_interactor: true }),
  botanical("black cohosh", ["actaea racemosa"]),
  botanical("red yeast rice", ["monascus purpureus"], { known_interactor: true }),
  botanical("rhodiola", ["rhodiola rosea"]),
  botanical("maca", ["lepidium meyenii"]),
  botanical("elderberry", ["sambucus nigra"]),
  botanical("cranberry", ["vaccinium macrocarpon"]),
  botanical("bilberry", ["vaccinium myrtillus"]),
  botanical("hawthorn", ["crataegus"]),
  botanical("feverfew", ["tanacetum parthenium"], { known_interactor: true }),
  botanical("licorice root", ["glycyrrhiza glabra", "licorice"], { known_interactor: true }),
  botanical("aloe vera", ["aloe barbadensis"]),
  botanical("cinnamon", ["cinnamon extract", "cinnamomum"]),
  botanical("fenugreek", ["trigonella foenum-graecum"]),
  botanical("senna", ["senna leaf", "cassia"]),
  botanical("yohimbe", ["pausinystalia yohimbe"], { known_interactor: true }),
  botanical("dong quai", ["angelica sinensis"], { known_interactor: true }),
];

// ---------------------------------------------------------------------------
// Excipients (§4.2 rule 6). ~40 common inactive/other ingredients.
// ---------------------------------------------------------------------------
const excipients: SubstanceRegistryEntry[] = [
  excipient("cellulose", ["microcrystalline cellulose", "vegetable cellulose"]),
  excipient("hypromellose", ["hydroxypropyl methylcellulose", "hpmc"]),
  excipient("methylcellulose"),
  excipient("croscarmellose sodium"),
  excipient("sodium starch glycolate"),
  excipient("guar gum"),
  excipient("xanthan gum"),
  excipient("acacia gum", ["gum arabic"]),
  excipient("gelatin"),
  excipient("glycerin", ["glycerol"]),
  excipient("magnesium stearate", ["vegetable magnesium stearate"]),
  excipient("stearic acid"),
  excipient("silicon dioxide", ["silica", "colloidal silicon dioxide"]),
  excipient("titanium dioxide"),
  excipient("rice flour"),
  excipient("corn starch", ["maize starch"]),
  excipient("maltodextrin"),
  excipient("dextrose"),
  excipient("sucrose"),
  excipient("lactose"),
  excipient("mannitol"),
  excipient("sorbitol"),
  excipient("xylitol"),
  excipient("polyethylene glycol", ["peg", "macrogol"]),
  excipient("polysorbate 80"),
  excipient("povidone", ["polyvinylpyrrolidone", "pvp"]),
  excipient("carnauba wax"),
  excipient("beeswax"),
  excipient("shellac"),
  excipient("talc"),
  excipient("calcium phosphate", ["dibasic calcium phosphate", "tricalcium phosphate"]),
  excipient("calcium silicate"),
  excipient("citric acid"),
  excipient("malic acid"),
  excipient("soy lecithin"),
  excipient("sunflower lecithin"),
  excipient("natural flavors"),
  excipient("artificial flavors"),
  excipient("fd&c blue 1", ["brilliant blue"]),
  excipient("fd&c red 40", ["allura red"]),
  excipient("fd&c yellow 6", ["sunset yellow"]),
  excipient("caramel color"),
  excipient("iron oxide"),
  excipient("mica"),
];

// ---------------------------------------------------------------------------
// Other supplement actives — non-nutrient, non-botanical (§4.3 "other").
// ---------------------------------------------------------------------------
const others: SubstanceRegistryEntry[] = [
  other("fish oil", ["omega-3", "omega 3", "fish oil concentrate"], "routine"),
  other("epa", ["eicosapentaenoic acid"], "routine"),
  other("dha", ["docosahexaenoic acid"], "routine"),
  other("melatonin", [], "notable"),
  other("coenzyme q10", ["coq10", "ubiquinol"], "notable"),
  other("l-theanine", ["theanine"], "routine"),
  other("glucosamine", ["glucosamine sulfate"], "routine"),
  other("chondroitin", ["chondroitin sulfate"], "routine"),
  other("msm", ["methylsulfonylmethane"], "routine"),
  other("alpha-lipoic acid", ["ala", "lipoic acid", "r-lipoic acid", "r-alpha-lipoic acid", "r-alpha lipoic acid", "sodium r-lipoate"], "notable"),
  other("benfotiamine", [], "notable"),
  other("hyaluronic acid", ["sodium hyaluronate"], "routine"),
  other("paba", ["para-aminobenzoic acid", "aminobenzoic acid"], "routine"),
  other("inositol", ["myo-inositol"], "routine"),
  other("collagen", ["collagen peptides"], "routine"),
  other("creatine", ["creatine monohydrate"], "routine"),
  other("taurine", [], "routine"),
  other("betaine", ["trimethylglycine", "tmg"], "routine"),
  other("probiotic", ["lactobacillus", "bifidobacterium"], "routine"),
];

/** The full curated registry seed, in a stable order (§4.3). */
export const curatedRegistry: SubstanceRegistryEntry[] = [
  ...rxActives,
  ...otcActives,
  ...nutrients,
  ...botanicals,
  ...excipients,
  ...others,
];
