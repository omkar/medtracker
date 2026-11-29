/**
 * Consumer-bucket normalization (docs/PLAN.md §5.1). Public surface for the
 * add-flow UI and its tests: the pure `normalizeQuery`, the query parser, the
 * `toConsumerBucket` mapper, and the seed catalog.
 */
export {
  catalogSuggestionFor,
  normalizeQuery,
  parseQuery,
  parseSearch,
  titleCase,
  type ParsedSearch,
  releaseChoicesForSuggestion,
  strengthChoices,
  type StrengthChoice,
  resolveSuggestion,
  variantKey,
  toConsumerBucket,
  withoutSearchStrength,
  type MedSuggestion,
  type ParsedStrength,
  type ReleaseChoice,
} from "./normalize";
export { curatedCatalog, medCatalog, rxtermsCatalog, type CatalogProduct, type MedCatalogEntry, type MedVariant } from "./catalog";
