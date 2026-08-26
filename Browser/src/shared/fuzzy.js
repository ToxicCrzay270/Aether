/**
 * Project-specific, dependency-free fuzzy matching for Aether's command UI.
 * The file intentionally works as both a CommonJS module and a browser script.
 */
(function attachFuzzy(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  if (root && typeof root === "object") {
    root.AetherFuzzy = api;
  }
})(typeof globalThis === "object" ? globalThis : this, function createFuzzy() {
  "use strict";

  /**
   * Scores a case-insensitive subsequence match.
   * A matching character is worth one point, or two when it immediately
   * follows the previous matched character. A failed subsequence returns -1.
   */
  function fuzzyScore(query, candidate) {
    const needle = String(query == null ? "" : query).trim().toLocaleLowerCase();
    const haystack = String(candidate == null ? "" : candidate).toLocaleLowerCase();

    if (!needle) return 0;

    let score = 0;
    let searchFrom = 0;
    let previousIndex = -2;

    for (const character of needle) {
      const matchIndex = haystack.indexOf(character, searchFrom);
      if (matchIndex === -1) return -1;

      score += matchIndex === previousIndex + 1 ? 2 : 1;
      previousIndex = matchIndex;
      searchFrom = matchIndex + 1;
    }

    return score;
  }

  /**
   * Filters and stably sorts an array by fuzzy match score.
   */
  function fuzzyFilter(items, query, getText) {
    const values = Array.isArray(items) ? items : [];
    const accessor = typeof getText === "function" ? getText : (value) => value;

    return values
      .map((item, index) => ({
        item,
        index,
        score: fuzzyScore(query, accessor(item)),
      }))
      .filter((entry) => entry.score >= 0)
      .sort((left, right) => right.score - left.score || left.index - right.index);
  }

  return Object.freeze({ fuzzyScore, fuzzyFilter });
});
