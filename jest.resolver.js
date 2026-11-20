/**
 * Custom Jest resolver for:
 * 1. @devtools/ imports -> devtools/services/
 * 2. Relative imports (.js -> .ts) for both test and source files
 */

const path = require('path');
const fs = require('fs');

module.exports = (request, options) => {
  // Handle @devtools/ imports
  if (request.startsWith('@devtools/')) {
    let devtoolsPath = request.replace('@devtools/', '');
    devtoolsPath = devtoolsPath.replace(/\.(js|ts)$/, '');

    const resolvedPath = path.join(options.rootDir, 'devtools', devtoolsPath);

    // Try with .ts extension first (TypeScript files)
    const tsPath = resolvedPath + '.ts';
    if (fs.existsSync(tsPath)) {
      return tsPath;
    }

    // Try with .js extension
    const jsPath = resolvedPath + '.js';
    if (fs.existsSync(jsPath)) {
      return jsPath;
    }

    // Try with index.ts
    const indexPath = path.join(resolvedPath, 'index.ts');
    if (fs.existsSync(indexPath)) {
      return indexPath;
    }

    // Try with index.js
    const indexJsPath = path.join(resolvedPath, 'index.js');
    if (fs.existsSync(indexJsPath)) {
      return indexJsPath;
    }
  }

  // Handle relative imports (.js -> .ts) for both test and source files
  if ((request.startsWith('./') || request.startsWith('../')) && request.endsWith('.js')) {
    const tsRequest = request.replace(/\.js$/, '.ts');
    
    // Manually resolve the path using the importing file's directory
    const resolvedPath = path.resolve(options.basedir, tsRequest);
    
    // Try with .ts extension
    if (fs.existsSync(resolvedPath)) {
      return resolvedPath;
    }
    
    // Try with .ts extension explicitly
    const tsPath = resolvedPath + '.ts';
    if (fs.existsSync(tsPath)) {
      return tsPath;
    }
    
    // Try with index.ts
    const indexPath = path.join(resolvedPath, 'index.ts');
    if (fs.existsSync(indexPath)) {
      return indexPath;
    }
    
    // Fall back to default resolver for the converted request
    try {
      return options.defaultResolver(tsRequest, options);
    } catch (e) {
      // Fall through to default resolver for original request
    }
  }

  // Use default resolver for all other imports
  return options.defaultResolver(request, options);
};