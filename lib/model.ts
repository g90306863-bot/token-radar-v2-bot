export interface Protocol {
  slug: string; name: string; category: string | null; chains: string[]; tvl_usd: number;
  change_7d: number | null; mcap_usd: number | null; listed_at: string | null;
  gecko_id: string | null; symbol: string | null;
}
export interface Snapshot { as_of: string; source: string; floor_usd: number; protocols: Protocol[]; watchlist: string[] }
export type Row = {
  rank:number; slug:string; name:string; category:string; chains:string[]; primary_chain:string; tvl_usd:number;
  change_7d:number|null; listed_at:string|null; age_days:number|null; watchlist:boolean; implied_value_usd:number;
  score:number; grade:string; multiple:number; multiple_source:string; growth_factor:number; age_factor:number;
  chain_factor:number; risk_factor:number; farm_steps:string[]; farm_cost:string; farm_time:string;
};
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
const median=(a:number[])=>{const x=[...a].sort((p,q)=>p-q),m=x.length>>1;return x.length%2?x[m]!:((x[m-1]!+x[m]!)/2)};
export function parseSnapshot(text:string):Snapshot {
  const s=JSON.parse(text) as Snapshot;
  if(!s||typeof s.as_of!=='string'||!Array.isArray(s.protocols)||!Array.isArray(s.watchlist))throw new Error('Invalid snapshot shape');
  return s;
}
const risk=(category:string|null)=>{
  // Explicit category discounts reflect strategy opacity and tail risk; all other categories use a modest haircut.
  const c=(category??'').toLowerCase();
  if(!category)return .88;
  if(c==='basis trading')return .82;if(c==='leveraged farming')return .80;if(c==='derivatives')return .88;
  if(c==='rwa')return .90;if(c==='cdp')return .92;if(c==='yield')return .94;
  if(c==='risk curators')return .90;if(c==='onchain capital allocator')return .92;
  if(c==='dexs'||c==='lending')return 1;if(c.includes('restak'))return .95;return .95;
};
const gas=(chain:string)=>/ethereum/i.test(chain)?'~$4-12':/base|arbitrum|optimism|polygon/i.test(chain)?'~$0.05-0.50':/solana/i.test(chain)?'~$0.01':/bsc|binance/i.test(chain)?'~$0.10-0.30':/tron/i.test(chain)?'~$1-3':/hyperliquid/i.test(chain)?'~$0.10':'~$0.50-2';
function plan(p:Protocol,chain:string,watchlist:boolean):string[]{
 const cat=p.category??'Uncategorised',low=cat.toLowerCase(),c=gas(chain);
 const size=p.tvl_usd>=500_000_000?'$500-$2,000':p.tvl_usd>=50_000_000?'$250-$1,000':'$100-$500';
 let action=`Use ${size} in the core product, confirm the receipt and record fees.`;
 if(low.includes('dex'))action=`Provide ${size} balanced liquidity in a deep pair, then make a small swap and record fees.`;
 else if(low.includes('lend'))action=`Supply ${size} of a liquid asset; borrow only if health factor stays above 1.6.`;
 else if(low.includes('curator')||low.includes('capital allocator'))action=`Deposit ${size} into a curated vault after checking allocations and withdrawal terms.`;
 else if(low.includes('yield')||low.includes('farm'))action=`Deposit ${size} of a supported stablecoin into a transparent vault after checking fees.`;
 else if(low.includes('restak')||low.includes('collateral'))action=`Restake ${size} equivalent of a supported asset after reviewing operator and unbonding terms.`;
 else if(low==='cdp')action=`Mint against ${size} collateral value only if the resulting collateral ratio has a clear liquidation buffer.`;
 else if(low.includes('derivative')||low.includes('basis'))action=`Use ${size} as margin for a small hedged position; record funding and liquidation distance.`;
 else if(low==='rwa')action=`Allocate ${size} only after confirming eligibility, minimums, and redemption terms.`;
 let maintenance='Check balances, fees, and announcements weekly; investigate any unexpected change.';
 if(low.includes('dex'))maintenance='Weekly: compare LP range and fees with impermanent loss; rebalance if out of range for more than 7 days.';
 else if(low.includes('lend'))maintenance='Weekly: check health factor, keep it above 1.6, and top up collateral before approaching that floor.';
 else if(low.includes('curator')||low.includes('capital allocator'))maintenance='Weekly: check curator allocation drift, underlying venue changes, and the withdrawal queue.';
 else if(low.includes('yield')||low.includes('farm'))maintenance='Weekly: verify the APY source and check for strategy contract changes.';
 else if(low.includes('restak')||low.includes('collateral'))maintenance='Weekly: review operator performance, slashing notices, and the remaining unbonding period.';
 else if(low==='cdp')maintenance='Weekly: check collateral ratio and stability fee; add collateral or repay if the buffer narrows.';
 else if(low.includes('derivative')||low.includes('basis'))maintenance='Daily: record funding rate sign and liquidation distance; reduce exposure if either moves against the hedge.';
 else if(low==='rwa')maintenance='Weekly: check the next redemption window and read newly published issuer reports.';
 const context=`${p.name} (${cat}, ${chain}); snapshot TVL $${Math.round(p.tvl_usd).toLocaleString('en-US')}.`;
 return [
 `${watchlist?'Watchlist priority:':'Early candidate below the house floor: size smaller and verify harder.'} ${context} Verify official docs, chain, contract, audits, and token status; no token marker is not proof. Allow 10-15 min.`,
 `Set up one wallet and fund it with ${size} plus ${c} gas; test the official app and keep a separate reserve. Allow 15-25 min.`,
 `${action} Confirm the position appears correctly and save its transaction. Allow 20-35 min.`,
 `${maintenance} Avoid sybil behavior: use one wallet only. Allow 10-15 min.`,
 `Exit if TVL falls over 30% in a week, an exploit occurs or withdrawals pause, or fees/APY stay negative for 2 weeks. Unwind costs about ${c}; allow 10-20 min and save position history screenshots.`,
 `Risks include contract, liquidity, lockup, and market loss; rewards are never guaranteed. After launch, verify claim and vesting terms through official channels before acting. Allow 10 min.`
 ];
}
export function buildRadar(snapshot:Snapshot):{board:Row[];radar:any}{
 const live=snapshot.protocols.filter(p=>(!!p.gecko_id||!!p.symbol)&&Number(p.mcap_usd)>0&&p.tvl_usd>0);
 const ratios=live.map(p=>({p,r:clamp(Number(p.mcap_usd)/p.tvl_usd,.02,4)}));
 const global=median(ratios.map(x=>x.r)); const byCat=new Map<string,number[]>();
 for(const x of ratios){const k=x.p.category??'';byCat.set(k,[...(byCat.get(k)??[]),x.r]);}
 const excluded=new Set(['cex','bridge','canonical bridge','liquid staking','liquid restaking','restaked btc']);
 const prefixes=/^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)/i;
 const eligible=snapshot.protocols.filter(p=>!p.gecko_id&&!p.symbol&&!excluded.has((p.category??'').toLowerCase())&&!/\b(?:wrapped|staked|staking)\b/i.test(p.name)&&!prefixes.test(p.name));
 let selected=[...eligible];
 if(selected.length>260){const watch=new Set(snapshot.watchlist),sort=(a:Protocol,b:Protocol)=>b.tvl_usd-a.tvl_usd||a.slug.localeCompare(b.slug);const pinned=selected.filter(p=>watch.has(p.slug));selected=[...pinned,...selected.filter(p=>!watch.has(p.slug)).sort(sort).slice(0,Math.max(0,260-pinned.length))];}
 if(selected.length<180){const have=new Set(selected.map(p=>p.slug));selected=[...selected,...snapshot.protocols.filter(p=>!have.has(p.slug)&&!p.gecko_id&&!p.symbol).sort((a,b)=>b.tvl_usd-a.tvl_usd).slice(0,180-selected.length)];}
 const today=Date.parse(`${snapshot.as_of}T00:00:00Z`),watch=new Set(snapshot.watchlist);
 const calc=selected.map(p=>{const cat=p.category??'', arr=byCat.get(cat)??[],mult=arr.length>=3?median(arr.map(r=>clamp(r,.02,4))):global,source=arr.length>=3?`category median (n=${arr.length})`:`global median (n=${ratios.length})`;
 const age=p.listed_at?Math.max(0,Math.floor((today-Date.parse(`${p.listed_at}T00:00:00Z`))/86400000)):null;
 const growth=p.change_7d==null?.97:clamp(1+.30*Math.tanh(p.change_7d/30),.72,1.32);
 const ageF=age===null?.85:clamp(.72+.38*Math.log1p(age)/Math.log1p(1825),.72,1.10);
 const chains=p.chains??[],chainF=chains.length?1+Math.min(.15,.035*Math.log2(chains.length)):.97,riskF=risk(p.category);
 const implied=Math.max(1000,Math.round(p.tvl_usd*mult*growth*ageF*chainF*riskF));return {p,age,mult,source,growth,ageF,chainF,riskF,implied};});
 calc.sort((a,b)=>b.implied-a.implied||b.p.tvl_usd-a.p.tvl_usd||a.p.slug.localeCompare(b.p.slug));
 const max=Math.log1p(calc[0]?.implied??1),min=Math.log1p(calc.at(-1)?.implied??1);
 let previous=Number.MAX_SAFE_INTEGER;
 const board:Row[]=calc.map((x,i)=>{let implied=Math.min(x.implied,previous-1);if(implied<1000)implied=1000;previous=implied;
 const norm=max===min?50:100*(Math.log1p(implied)-min)/(max-min);const score=clamp(norm*.88+clamp(50+(x.growth-1)*80,0,100)*.07+clamp(x.ageF*75,0,100)*.05,1,100);
 const chain=x.p.chains?.[0]??'Unknown',isWatch=watch.has(x.p.slug),size=x.p.tvl_usd>=500_000_000?'$500-$2,000':x.p.tvl_usd>=50_000_000?'$250-$1,000':'$100-$500';return {rank:i+1,slug:x.p.slug,name:x.p.name,category:x.p.category??'Uncategorised',chains:x.p.chains??[],primary_chain:chain,tvl_usd:x.p.tvl_usd,change_7d:x.p.change_7d,listed_at:x.p.listed_at,age_days:x.age,watchlist:isWatch,implied_value_usd:implied,score:Math.round(score*10)/10,grade:score>=70?'A':score>=50?'B':score>=32?'C':'D',multiple:Math.round(x.mult*10000)/10000,multiple_source:x.source,growth_factor:Math.round(x.growth*10000)/10000,age_factor:Math.round(x.ageF*10000)/10000,chain_factor:Math.round(x.chainF*10000)/10000,risk_factor:Math.round(x.riskF*10000)/10000,farm_steps:plan(x.p,chain,isWatch),farm_cost:`${size} + ${gas(chain)} gas`,farm_time:'Setup 15-25 min; weekly 10-15 min'};});
 const categories=[...new Set(board.map(r=>r.category))].sort(),freq=new Map<string,number>();for(const r of board)for(const c of r.chains)freq.set(c,(freq.get(c)??0)+1);
 const comps=[...new Set(board.map(r=>r.category))].map(category=>{const a=byCat.get(category)??[];return {category,multiple:a.length>=3?median(a.map(v=>clamp(v,.02,4))):global,n:a.length>=3?a.length:ratios.length};}).sort((a,b)=>b.n-a.n||a.category.localeCompare(b.category));comps.push({category:'Global',multiple:global,n:ratios.length});
 const liveAll=snapshot.protocols.filter(p=>!!p.gecko_id||!!p.symbol),examples=[...liveAll].sort((a,b)=>b.tvl_usd-a.tvl_usd).slice(0,8).map(p=>({slug:p.slug,name:p.name,category:p.category??'Uncategorised',tvl_usd:p.tvl_usd,mcap_usd:p.mcap_usd,symbol:p.symbol}));
 const radar={meta:{as_of:snapshot.as_of,source:snapshot.source,floor_usd:snapshot.floor_usd,total_protocols:snapshot.protocols.length,watchlist_count:snapshot.watchlist.length,rows_count:board.length,total_implied_usd:board.reduce((n,r)=>n+r.implied_value_usd,0),board_tvl_usd:board.reduce((n,r)=>n+r.tvl_usd,0),early_count:board.filter(r=>!r.watchlist).length,live:{count:liveAll.length,total_tvl_usd:liveAll.reduce((n,p)=>n+p.tvl_usd,0),total_mcap_usd:liveAll.reduce((n,p)=>n+(p.mcap_usd??0),0),examples}},model:{formula:'Implied value = TVL x category mcap/TVL multiple x growth x age x chains x risk',notes:['Comparable multiples use snapshot protocols with a live symbol or Gecko ID and positive market cap and TVL; ratio is clamped to 0.02-4.','Category multiple is the category median with at least three comparables; otherwise the global median is used.','Growth uses a dampened tanh of 7-day change; missing change receives a 0.97 discount.','Age rewards operating history through a logarithmic factor; missing listing dates receive 0.85.','Chain factor rewards broader deployment modestly; category risk discounts address strategy opacity and tail risk.','Every board row is pre-token only; live-token protocols are summarized separately. “Records no token” reflects these snapshot fields, not proof that no token exists.'],comparables:comps},categories,chains:[...freq.keys()].sort((a,b)=>freq.get(b)!-freq.get(a)!||a.localeCompare(b)),rows:board};
 return {board,radar};
}
export function dataScript(radar:unknown):string{return `window.RADAR = ${JSON.stringify(radar).replace(/<\/script/gi,'<\\/script')};\n`;}
export function boardIssue(board:Row[],snapshot:Snapshot):string|null{
 if(board.length<100||board.length>4000)return `board has ${board.length} rows; expected 100-4000`;
 const allowed=new Set(snapshot.protocols.map(p=>p.slug)),seen=new Set<string>();let prev=Infinity;
 for(let i=0;i<board.length;i++){const r=board[i]!;if(!allowed.has(r.slug))return `row ${i+1} slug is absent from snapshot`;if(seen.has(r.slug))return `duplicate slug ${r.slug}`;seen.add(r.slug);if(r.rank!==i+1)return `rank mismatch at row ${i+1}`;if(!Number.isInteger(r.implied_value_usd)||r.implied_value_usd<=0)return `invalid implied value for ${r.slug}`;if(r.implied_value_usd>=prev)return `implied values must strictly decrease (${r.slug})`;prev=r.implied_value_usd;if(!Array.isArray(r.farm_steps)||r.farm_steps.length<3||r.farm_steps.length>12||r.farm_steps.some(s=>s.trim()!==s||s.length<20||s.length>600))return `invalid farm_steps for ${r.slug}`;}
 if(new Set(board.map(r=>r.implied_value_usd)).size===1)return 'all implied values are equal';for(const s of snapshot.watchlist)if(!seen.has(s))return `watchlist slug missing: ${s}`;return null;
}
