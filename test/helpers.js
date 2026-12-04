const fs = require('node:fs');
const path = require('node:path');

// Minimal CSV reader for data/team_directory.csv (quoted fields, no embedded quotes).
function loadDirectory() {
  const lines = fs.readFileSync(path.join(__dirname, '..', 'data', 'team_directory.csv'), 'utf8').trim().split(/\r?\n/);
  const split = (line) => [...line.matchAll(/"([^"]*)"|([^,]+)/g)].map((m) => m[1] ?? m[2]);
  const headers = split(lines[0]);
  return lines.slice(1).map((l) => Object.fromEntries(split(l).map((v, i) => [headers[i], v])));
}

module.exports = { loadDirectory };
