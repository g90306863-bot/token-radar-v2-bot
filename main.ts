/**
 * Token Launch Radar builder.
 * Inputs: snapshot.json (or a snapshot path) plus optional screenshot assets.
 * Outputs: deterministic board.json, data.js, copied dashboard assets, and dossier.json when screenshots exist.
 * Gate shape: validate snapshot -> build and validate ranked board -> write output artifacts.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-board.ts';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';

const root=dirname(fileURLToPath(import.meta.url));
const args=process.argv.slice(2);let input:string|undefined,output:string|undefined;
for(let i=0;i<args.length;i++){if(args[i]==='--input')input=args[++i];else if(args[i].startsWith('--input='))input=args[i].slice(8);else if(args[i]==='--output')output=args[++i];else if(args[i].startsWith('--output='))output=args[i].slice(9);else throw new Error(`unknown argument ${args[i]}`);}
const inArg=input??process.env.MAKEFUN_INPUT_DIR??'/input';
const inputPath=resolve(inArg.endsWith('.json')?inArg:join(inArg,'snapshot.json'));
const outPath=resolve(output??process.env.MAKEFUN_OUTPUT_DIR??'/output');
const snapshot=parseSnapshot(readFileSync(inputPath,'utf8'));
const {board,radar}=buildRadar(snapshot);const issue=boardIssue(board,snapshot);if(issue){console.error(`board rejected: ${issue}`);process.exit(1);}
mkdirSync(outPath,{recursive:true});writeFileSync(join(outPath,'board.json'),JSON.stringify({rows:board},null,2)+'\n');writeFileSync(join(outPath,'data.js'),dataScript(radar));
for(const name of ['dashboard','screenshots']){const src=join(root,name),dest=join(outPath,name);mkdirSync(dest,{recursive:true});if(existsSync(src))for(const entry of readdirSync(src,{withFileTypes:true}))if(!entry.name.startsWith('.')&&entry.isFile())cpSync(join(src,entry.name),join(dest,entry.name));}
const shots=readdirSync(join(outPath,'screenshots')).filter(n=>!n.startsWith('.'));
if(shots.length>=3){const dossierPath=join(outPath,'dossier.json');writeFileSync(dossierPath,buildDossier(outPath,{text_max_bytes:65536}));console.log(`dossier bytes: ${readFileSync(dossierPath).byteLength}`);}else console.error('dossier skipped: screenshots pending');
if(!existsSync(join(outPath,'dashboard','index.html'))){console.error(`required dashboard missing: ${join(outPath,'dashboard','index.html')}`);process.exit(1);}
console.log(`protocols: ${snapshot.protocols.length}`);console.log(`watchlist: ${snapshot.watchlist.length}`);console.log(`rows: ${board.length}`);console.log(`early: ${radar.meta.early_count}`);console.log(`live set aside: ${radar.meta.live.count}`);console.log(`top: ${board[0]?.slug} $${board[0]?.implied_value_usd}`);
