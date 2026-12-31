import { readFileSync } from 'node:fs';
import { parseStatement, analyse, buildReport, detectCurrency, SAMPLE } from './src/core.js';
const file = process.argv[2];
const text = file ? readFileSync(file, 'utf8') : SAMPLE;
const result = analyse(parseStatement(text));
console.log(buildReport(result, detectCurrency(text)));
