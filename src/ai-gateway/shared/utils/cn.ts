// Utility function to merge class names
// Handles conditional classes and removes duplicates

import { collapseWhitespace } from "../../i18n/caseInsensitiveReplace";

export function cn(...classes) {
  return collapseWhitespace(classes.filter(Boolean).join(" ")).trim();
}
