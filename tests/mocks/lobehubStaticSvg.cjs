'use strict';

/**
 * `@lobehub/icons-static-svg` ships one SVG file per brand and is not linked
 * into the root Jest workspace. BrandIcons only uses the imported value as an
 * `<img src>`; a stable data URI keeps the module resolvable and the render
 * deterministic without shipping 2k brand assets to the test runner.
 */
module.exports =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="%23334155"/></svg>';
