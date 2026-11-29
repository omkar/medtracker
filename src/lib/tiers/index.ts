/**
 * The two separate significance mechanisms (docs/PLAN.md §4):
 *  - §4.1 product placement — which sheet section a product's row appears in.
 *  - §4.2 substance tiers — how a substance is treated in the aggregate views.
 *
 * Both are pure, deterministic functions with fixture tests. They are kept
 * separate on purpose (§4): product visibility is about *intent*, substance
 * treatment is about *pharmacology in aggregate*.
 */
export * from "./units";
export * from "./placement";
export * from "./tiers";
