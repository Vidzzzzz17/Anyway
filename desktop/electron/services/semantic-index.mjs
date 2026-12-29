import fs from "node:fs/promises";
import path from "node:path";
const IGNORED = new Set([".git",".next",".nuxt",".output",".turbo",".vercel","node_modules","vendor","dist","build","release","coverage","out",".venv","__pycache__"]);
const TEXT_FILE = /\.(?:[cm]?[jt]sx?|vue|svelte|astro|py|rs|go|java|kt|swift|c|h|cpp|hpp|cs|php|rb|ex|exs|md|mdx|json|ya?ml|toml|css|scss|html|sql)$/i;
const STOP = new Set("about after again against all also and any are as at be been before between both but by can could did do does doing down during each few for from further had has have having he her here hers herself him himself his how i if in into is it its itself just me more most my myself no nor not of off on once only or other our ours ourselves out over own same she should so some such than that the their theirs them themselves then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours".split(" "));
const WORD = /[\p{L}\p{N}_$-]{2,}/gu;
function normalizeTerm(term) {
 let value=term.toLowerCase();
 if(value.length>5&&value.endsWith("ies"))value=value.slice(0,-3)+"y";
 else if(value.length>4&&value.endsWith("s")&&!value.endsWith("ss"))value=value.slice(0,-1);
 if(value.length>6&&value.endsWith("ed"))value=value.slice(0,-2)+(value.endsWith("ved")?"e":"");
 if(value.length>7&&value.endsWith("ing"))value=value.slice(0,-3);
 return value;
}
function termsOf(value) {
 const expanded=String(value??"").replace(/([a-z0-9])([A-Z])/g,"$1 $2").toLowerCase();
 return (expanded.match(WORD)??[]).map(normalizeTerm).filter((term)=>term.length>1&&!STOP.has(term)).slice(0,12000);
}
function excerptFor(content, terms) {
 const lines=content.split(/\r\n?|\n/); let best=null;
 for(let i=0;i<lines.length;i++){const line=lines[i].trim();if(!line)continue;const text=line.toLowerCase();const hits=terms.reduce((n,t)=>n+(text.includes(t)?1:0),0);if(hits&&(!best||hits>best.hits))best={line:i+1,text:line.slice(0,220),hits};}
 return best;
}
/** Incremental, in-memory lexical index. Reads source text only; never writes into the workspace. */
export class SemanticProjectIndex {
 constructor(root,options={}){if(typeof root!=="string"||!path.isAbsolute(root))throw new Error("An absolute workspace path is required.");this.root=path.resolve(root);this.maxFiles=options.maxFiles??2000;this.maxFileBytes=options.maxFileBytes??256*1024;this.maxTotalBytes=options.maxTotalBytes??32*1024*1024;this.documents=new Map();this.lastStats={indexed:0,reused:0,removed:0,limited:false};}
 async refresh(){
  const root=await fs.realpath(this.root);const seen=new Set();const queue=[{dir:root,depth:0}];let visited=0,bytes=0,indexed=0,reused=0,limited=false;
  while(queue.length){const current=queue.shift();if(current.depth>14){limited=true;continue;}const entries=await fs.readdir(current.dir,{withFileTypes:true}).catch(()=>[]);
   for(const entry of entries){if(entry.name.startsWith(".")||IGNORED.has(entry.name.toLowerCase())||entry.isSymbolicLink())continue;const absolute=path.join(current.dir,entry.name);
    if(entry.isDirectory()){queue.push({dir:absolute,depth:current.depth+1});continue;}if(!entry.isFile()||!TEXT_FILE.test(entry.name))continue;
    if(visited>=this.maxFiles||bytes>=this.maxTotalBytes){limited=true;break;}visited++;const relative=path.relative(root,absolute).split(path.sep).join("/");seen.add(relative);
    const real=await fs.realpath(absolute).catch(()=>null);if(!real)continue;const rel=path.relative(root,real);if(rel.startsWith("..")||path.isAbsolute(rel))continue;
    const stat=await fs.stat(real).catch(()=>null);if(!stat?.isFile()||stat.size>this.maxFileBytes||bytes+stat.size>this.maxTotalBytes){limited=true;continue;}bytes+=stat.size;
    const previous=this.documents.get(relative);if(previous&&previous.mtimeMs===stat.mtimeMs&&previous.size===stat.size){reused++;continue;}
    const buffer=await fs.readFile(real).catch(()=>null);if(!buffer||buffer.includes(0)){this.documents.delete(relative);continue;}
    const content=buffer.toString("utf8"),terms=termsOf(relative+" "+content),frequencies=new Map();for(const term of terms)frequencies.set(term,(frequencies.get(term)??0)+1);
    this.documents.set(relative,{relative,absolute,mtimeMs:stat.mtimeMs,size:stat.size,content,frequencies,length:terms.length});indexed++;
   }if(limited)break;
  }
  let removed=0;if(!limited){for(const relative of this.documents.keys())if(!seen.has(relative)){this.documents.delete(relative);removed++;}}
  this.lastStats={indexed,reused,removed,limited};return this.lastStats;
 }
 async search(query,limit=8){
  const queryTerms=[...new Set(termsOf(query))].slice(0,12);if(!queryTerms.length)return{results:[],stats:this.lastStats};await this.refresh();
  const total=Math.max(1,this.documents.size),scored=[];
  for(const doc of this.documents.values()){let score=0;for(const term of queryTerms){const frequency=doc.frequencies.get(term)??0;if(!frequency)continue;let containing=0;for(const candidate of this.documents.values())if(candidate.frequencies.has(term))containing++;const idf=Math.log(1+(total-containing+0.5)/(containing+0.5));const tf=frequency*2.2/(frequency+1.2*(0.25+0.75*doc.length/500));score+=idf*tf;if(doc.relative.toLowerCase().includes(term))score+=1.5;}
   if(score>0){const excerpt=excerptFor(doc.content,queryTerms);scored.push({path:doc.absolute,relative:doc.relative,score:Number(score.toFixed(4)),line:excerpt?.line??1,excerpt:excerpt?.text??doc.content.slice(0,180)});}
  }scored.sort((a,b)=>b.score-a.score||a.relative.localeCompare(b.relative));return{results:scored.slice(0,Math.max(1,Math.min(20,limit))),stats:this.lastStats};
 }
}
