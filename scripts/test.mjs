// 60 random auctions checked against an independent reference model, plus attack and rescue cases. Runs on a local anvil.
import path from 'node:path'; import {createRequire} from 'node:module'; import {spawn} from 'node:child_process'; import {build} from './compile.mjs';
import {createPublicClient,createWalletClient,http,parseEther,keccak256,toHex,defineChain,encodePacked} from 'viem'; import {mnemonicToAccount} from 'viem/accounts';
const Z=build({'Mock.sol':{content:'// SPDX-License-Identifier: MIT\npragma solidity 0.8.28; import "@pythnetwork/entropy-sdk-solidity/MockEntropy.sol"; contract Bad { address public ownerOf; bool jam; function setJam(bool j) external {jam=j;} function transferFrom(address,address to,uint256) external { require(!jam,"jam"); ownerOf=to; } }'}});
const A=Z.BlockAuction,L=Z.LockedPosition,T=Z.TestToken,B=Z.BlockhashEntropy,M=Z.MockEntropy,X=Z.Bad;
const pkg=`@foundry-rs/anvil-${process.platform}-${process.arch==='x64'?'amd64':process.arch}`;
const bin=path.join(path.dirname(createRequire(import.meta.url).resolve(pkg+'/package.json')),'bin',process.platform==='win32'?'anvil.exe':'anvil');
const an=spawn(bin,['--silent','--port','8599','--no-mining'],{stdio:'inherit'}); await new Promise(r=>setTimeout(r,1500));
const chain=defineChain({id:31337,name:'a',nativeCurrency:{name:'M',symbol:'M',decimals:18},rpcUrls:{default:{http:['http://127.0.0.1:8599']}}});
const pub=createPublicClient({chain,transport:http(undefined,{timeout:120_000}),cacheTime:0}); const rpc=(m,p=[])=>pub.request({method:m,params:p});
const acc=[...Array(8)].map((_,i)=>mnemonicToAccount('test test test test test test test test test test test junk',{addressIndex:i}));
const w=acc.map(a=>createWalletClient({account:a,chain,transport:http()}));
const mine=(n=1)=>rpc('anvil_mine',[toHex(n)]);
const gas={}; 
async function send(i,address,c,fn,args,value=0n){ await pub.simulateContract({address,abi:c.abi,functionName:fn,args,value,account:acc[i]}); const h=await w[i].writeContract({address,abi:c.abi,functionName:fn,args,value,gas:3000000n}); await mine(); const r=await pub.getTransactionReceipt({hash:h}); if(r.status!=='success')throw Error(fn+' reverted'); gas[fn]=Math.max(gas[fn]||0,Number(r.gasUsed)); return r;}
const fails=async(p,msg)=>{try{await p}catch(e){if(!String(e).includes(msg))throw Error('wrong revert, wanted '+msg+': '+String(e).slice(0,300));ok++;return} throw Error('should revert: '+msg)};
async function dep(c,args=[]){const h=await w[0].deployContract({...c,args,gas:8000000n});await mine();const r=await pub.getTransactionReceipt({hash:h}); gas['deploy']=Math.max(gas.deploy||0,Number(r.gasUsed));return r.contractAddress}
const read=(address,c,fn,args=[])=>pub.readContract({address,abi:c.abi,functionName:fn,args});
let ok=0; const eq=(a,b,m)=>{if(a!==b)throw Error(`${m}: ${a} != ${b}`);ok++};
try{
const prov='0x6CC14824Ea2918f5De5C2f75A9Da968ad4BD6344';
const cash=await dep(T,['Test Dollar','tUSD']), tok=await dep(T,['Demo','DEMO']), lock=await dep(L), mock=await dep(M,[prov]), bh=await dep(B);
const treas=acc[7].address;
const F=await dep(A,[cash,mock,treas]); const F2=await dep(A,[cash,bh,treas]);
await w[0].sendTransaction({to:F,value:parseEther('1')}); await mine();
for(let i=1;i<=6;i++){await send(i,cash,T,'mint',[acc[i].address,parseEther('10000000')]);for(const f of[F,F2])await send(i,cash,T,'approve',[f,2n**256n-1n]);}
for(const f of[F,F2]) await send(1,lock,L,'setApprovalForAll',[f,true]);
await send(1,tok,T,'mint',[acc[1].address,parseEther('1000000')]); await send(1,tok,T,'approve',[lock,2n**256n-1n]);
let seed=7; const rnd=n=>{seed=(seed*1103515245+12345)%2147483648;return seed%n};
const now=async()=>Number((await pub.getBlock()).timestamp); const bal=a=>read(cash,T,'balanceOf',[a]);
let sold=0,unsold=0,late=0;
for(let k=0;k<60;k++){
 const real=k%3==2, f=real?F2:F; 
 await send(1,lock,L,'lock',[tok,parseEther('100'),BigInt(await now()+100000)]); const tid=await read(lock,L,'count');
 const reserve=parseEther('100'); const open=BigInt(rnd(6)),span=BigInt(10+rnd(40));
 await send(1,f,A,'start',[lock,tid,reserve,open,span]); const id=await read(f,A,'count');
 const before={}; for(let i=1;i<=7;i++)before[i]=await bal(acc[i].address);
 let top=0n,bids=[]; let [a]=await read(f,A,'snapshot',[id]);
 const nb=rnd(14);
 for(let j=0;j<nb;j++){ await mine(1+rnd(4)); if(await pub.getBlockNumber()+1n>a.endBlock)break; const i=2+rnd(5); const amt=top===0n?reserve+BigInt(rnd(5))*10n**18n:top+top/50n+BigInt(rnd(9999)); 
   // sometimes two bids in one block
   if(rnd(4)==0&&j>0){ const i2=2+rnd(5); if(i2!==i){ const amt2=amt+amt/50n; const n1=await pub.getTransactionCount({address:acc[i].address}); await w[i].writeContract({address:f,abi:A.abi,functionName:'bid',args:[id,amt],gas:500000n,maxPriorityFeePerGas:3000000000n,maxFeePerGas:10n**11n}); await w[i2].writeContract({address:f,abi:A.abi,functionName:'bid',args:[id,amt2],gas:500000n,maxPriorityFeePerGas:1000000000n,maxFeePerGas:10n**11n}); await mine(); const [,bs]=await read(f,A,'snapshot',[id]); const added=bs.slice(bids.length); if(added.length!==2||added[0].blockNo!==added[1].blockNo)throw Error('same block bids '+added.length); for(const x of added)bids.push({i:x.bidder===acc[i].address?i:i2,amt:x.amount,b:x.blockNo}); top=amt2; continue;} }
   const r=await send(i,f,A,'bid',[id,amt]); bids.push({i,amt,b:r.blockNumber}); top=amt; }
 if(k==0){await fails(send(1,f,A,'bid',[id,top*2n+reserve]),'seller');await fails(send(2,f,A,'draw',[id]),'still open');}
 if(k==1&&top)await fails(send(2,f,A,'bid',[id,top+1n]),'raise 1%');
 const bn=await pub.getBlockNumber(); if(bn<=a.endBlock)await mine(Number(a.endBlock-bn)+1);
 await fails(send(2,f,A,'bid',[id,top*2n+reserve]),'closed');
 const rs=await send(7,f,A,'draw',[id]);
 if(bids.length){ await fails(send(2,f,A,'settle',[id]),'not revealed');
  if(real){const s=await read(bh,B,'seq');await mine(3);await send(7,bh,B,'fulfill',[s]);} else { const s=(await read(mock,M,'getProviderInfoV2',[prov])).sequenceNumber-1n; await fails(send(2,f,A,'_entropyCallback',[s,prov,keccak256('0x01')]),'only entropy'); await send(7,mock,M,'mockReveal',[prov,s,keccak256(encodePacked(['uint256'],[BigInt(k)]))]); }
  [a]=await read(f,A,'snapshot',[id]); if(a.closeBlock<a.windowStart||a.closeBlock>a.endBlock)throw Error('range');
  await send(7,f,A,'settle',[id]); }
 // reference model
 [a]=await read(f,A,'snapshot',[id]); const exp={}; for(let i=1;i<=7;i++)exp[i]=before[i];
 let W=-1; if(bids.length)for(let b=a.closeBlock;b>=a.startBlock&&W<0;b--)for(let q=bids.length-1;q>=0;q--)if(bids[q].b===b){W=q;break}
 if(W<0){unsold++;eq(await read(lock,L,'ownerOf',[tid]),acc[1].address,'nft back');eq(a.price,0n,'price0')}
 else{sold++; if(W!==bids.length-1)late++; const win=bids[W]; eq(a.winner,acc[win.i].address,'winner');eq(a.price,win.amt,'price');eq(await read(lock,L,'ownerOf',[tid]),a.winner,'nft');
  const led={};let tot=0n; for(let b=a.startBlock;b<win.b;b++){let q=-1;for(let z=0;z<bids.length;z++)if(bids[z].b<=b)q=z; if(q>=0&&bids[q].i!==win.i){led[bids[q].i]=(led[bids[q].i]||0n)+1n;tot++}}
  const gain=win.amt-reserve,fee=gain*500n/10000n,reward=tot?gain*1000n/10000n:0n; eq(a.leaderBlocks,tot,'leaderBlocks');
  exp[1]+=win.amt-fee-reward;exp[7]+=fee;exp[win.i]-=win.amt;for(const i in led)exp[i]+=reward*led[i]/tot; if(exp[1]-before[1]<reserve)throw Error('seller below reserve'); }
 for(let i=2;i<=6;i++)try{await send(7,f,A,'claim',[id,acc[i].address])}catch(e){if(!String(e).includes('nothing'))throw e}
 for(let i=1;i<=7;i++)eq(await bal(acc[i].address),exp[i],`balance ${i} auction ${k}`);
}
if(await bal(F)>1000n||await bal(F2)>1000n)throw Error('dust '+await bal(F)); ok++;
// withdraw after unlock, not before
await send(1,lock,L,'lock',[tok,parseEther('5'),BigInt(await now()+500)]); const t=await read(lock,L,'count'); await fails(send(1,lock,L,'withdraw',[t]),'still locked'); await fails(send(2,lock,L,'withdraw',[t]),'not owner'); await rpc('evm_increaseTime',[600]); await mine(); await send(1,lock,L,'withdraw',[t]);
// stuck randomness -> rescue, full refund
await send(1,lock,L,'lock',[tok,parseEther('5'),BigInt(await now()+500000)]); const t2=await read(lock,L,'count'); await send(1,F,A,'start',[lock,t2,100n,0n,10n]); let id=await read(F,A,'count'); let b0=await bal(acc[2].address); await send(2,F,A,'bid',[id,parseEther('7')]); await mine(12); await send(3,F,A,'draw',[id]); await fails(send(3,F,A,'rescue',[id]),'not stuck'); await mine(1001); await send(3,F,A,'rescue',[id]); await send(3,F,A,'claim',[id,acc[2].address]); eq(await bal(acc[2].address),b0,'rescue refund'); eq(await read(lock,L,'ownerOf',[t2]),acc[1].address,'rescue nft');
// hostile NFT cannot trap money
const bad=await dep(X); await send(1,F,A,'start',[bad,1n,100n,5n,10n]); id=await read(F,A,'count'); b0=await bal(acc[2].address); await send(2,F,A,'bid',[id,parseEther('7')]); await mine(20); await send(3,F,A,'draw',[id]); const s=(await read(mock,M,'getProviderInfoV2',[prov])).sequenceNumber-1n; await send(7,mock,M,'mockReveal',[prov,s,keccak256('0x02')]); await send(1,bad,X,'setJam',[true]); await fails(send(3,F,A,'settle',[id]),'jam'); await mine(1001); await send(3,F,A,'rescue',[id]); await send(3,F,A,'claim',[id,acc[2].address]); eq(await bal(acc[2].address),b0,'jam refund');
console.log('PASS checks',ok,'| sold',sold,'unsold',unsold,'| last bidder did NOT win in',late,'| max gas',gas);
}catch(e){console.log('FAIL',e);process.exitCode=1}finally{an.kill()}
