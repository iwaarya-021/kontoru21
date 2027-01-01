const fs = require('fs');
const path = require('path');

// Read all JS files
const files = ['config.js', 'state.js', 'timer.js', 'ui.js', 'audio.js', 'push.js', 'cloud.js', 'scan.js', 'main.js'];
const fileContents = {};
const exports = {};
const imports = {};

files.forEach(f => {
  const content = fs.readFileSync(path.join('js', f), 'utf8');
  fileContents[f] = content;
  
  // Find exports
  const exportMatches = content.match(/^export\s+(?:const|let|var|function|class|async\s+function)\s+(\w+)/gm) || [];
  exports[f] = exportMatches.map(m => m.match(/export\s+(?:const|let|var|function|class|async\s+function)\s+(\w+)/)[1]);
  
  // Find re-exports
  const reexportMatches = content.match(/^export\s+\{([^}]+)\}/gm) || [];
  reexportMatches.forEach(m => {
    const items = m.match(/\{([^}]+)\}/)[1].split(',').map(s => s.trim());
    exports[f].push(...items);
  });
  
  // Find imports
  const importMatches = content.match(/^import\s+.*\s+from\s+['"](\.[^'"]+)['"]/gm) || [];
  imports[f] = {};
  importMatches.forEach(m => {
    const fromMatch = m.match(/from\s+['"](\.[^'"]+)['"]/);
    const importedMatch = m.match(/import\s+(\{.*?\}|\w+)/);
    if (fromMatch && importedMatch) {
      const from = fromMatch[1];
      const imported = importedMatch[1].replace(/[{}]/g, '').split(',').map(s => s.trim().split(/\s+as\s+/)[0].trim());
      if (!imports[f][from]) imports[f][from] = [];
      imports[f][from].push(...imported);
    }
  });
});

// All available exports by source file
const allExports = {};
files.forEach(f => {
  allExports[f] = exports[f] || [];
});

console.log("=== EXPORTS ===");
Object.entries(exports).forEach(([f, e]) => console.log(f + ': ' + e.join(', ')));

console.log("\n=== IMPORTS ===");
Object.entries(imports).forEach(([f, imp]) => {
  Object.entries(imp).forEach(([from, items]) => {
    console.log(f + ' from ' + from + ': ' + items.join(', '));
  });
});

// Check each file for undeclared identifiers
const globalIdentifiers = new Set([
  // Browser globals
  'window', 'document', 'navigator', 'console', 'Date', 'Math', 'JSON', 'Promise',
  'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
  'fetch', 'AbortController', 'URL', 'URLSearchParams', 'localStorage',
  'performance', 'Blob', 'Image', 'canvas', 'AudioContext', 'webkitAudioContext',
  'Notification', 'serviceWorker', 'PushManager', 'atob', 'btoa',
  'Error', 'Number', 'String', 'Array', 'Object', 'Map', 'Set', 'RegExp',
  'parseInt', 'parseFloat', 'isFinite', 'isNaN', 'encodeURIComponent',
  'Uint8Array', 'FileReader', 'FormData', 'crypto'
]);

files.forEach(f => {
  const content = fileContents[f];
  const lines = content.split('\n');
  
  // Collect declared identifiers in this file
  const declared = new Set(globalIdentifiers);
  
  // Local declarations (const, let, var, function, class, import)
  const declMatches = content.match(/(?:^|\s)(?:const|let|var|function|class)\s+(\w+)/gm) || [];
  declMatches.forEach(m => {
    const match = m.match(/(?:const|let|var|function|class)\s+(\w+)/);
    if (match) declared.add(match[1]);
  });
  
  // Imported identifiers
  Object.values(imports[f] || {}).flat().forEach(id => declared.add(id));
  
  // Function parameters
  const paramMatches = content.match(/function\s+\w+\s*\(([^)]*)\)/gm) || [];
  paramMatches.forEach(m => {
    const params = m.match(/\(([^)]*)\)/)[1].split(',').map(p => p.trim().split(/\s+/)[0].replace(/=.*/, ''));
    params.forEach(p => { if (p) declared.add(p); });
  });
  
  // Arrow function parameters
  const arrowMatches = content.match(/(\w+)\s*=>/gm) || [];
  arrowMatches.forEach(m => {
    const match = m.match(/(\w+)\s*=>/);
    if (match) declared.add(match[1]);
  });
  
  // for...of, for...in variables
  const forMatches = content.match(/for\s+\(?\s*(?:const|let|var)\s+(\w+)/gm) || [];
  forMatches.forEach(m => {
    const match = m.match(/(?:const|let|var)\s+(\w+)/);
    if (match) declared.add(match[1]);
  });
  
  // Check for potentially undeclared identifiers (capitalized or known patterns)
  // This is a heuristic - look for identifiers that look like imports but aren't declared
  const identifierRegex = /\b([A-Z_][A-Z0-9_]*|[a-z][a-zA-Z0-9]*(?:[A-Z][a-zA-Z0-9]*)+)\b/g;
  const potentialUndeclared = new Set();
  
  lines.forEach((line, i) => {
    // Skip comments
    const cleanLine = line.replace(/\/\/.*$/, '').replace(/\/\*[\s\S]*?\*\//g, '');
    let match;
    while ((match = identifierRegex.exec(cleanLine)) !== null) {
      const id = match[1];
      // Skip if declared
      if (!declared.has(id) && !id.match(/^[a-z]+$/)) {
        // Check if it's used in a way that suggests it should be imported
        const context = cleanLine.substring(Math.max(0, match.index - 20), match.index + 30);
        if (context.includes(id + '(') || context.includes('.' + id) || context.includes(' ' + id + ' ') || context.includes('=' + id) || context.includes(':' + id)) {
          potentialUndeclared.add({ id, line: i + 1, context: context.trim() });
        }
      }
    }
  });
  
  if (potentialUndeclared.size > 0) {
    console.log('\n=== ' + f + ' - Potential undeclared identifiers ===');
    potentialUndeclared.forEach(u => {
      console.log('  Line ' + u.line + ': ' + u.id + ' | ' + u.context);
    });
  }
});

console.log('\n=== CHECK COMPLETE ===');