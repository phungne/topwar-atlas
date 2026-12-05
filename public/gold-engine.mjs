import {isValidVisaPercent} from './engine.mjs';
export {isValidVisaPercent};

export const goldCurrencies=Object.freeze([
 'USD','EUR','GBP','JPY','KRW','HKD','TWD','AED','AUD','BRL','CAD','CHF','CLP','CZK','DKK','EGP','HUF','IDR','ILS','INR','JOD','KZT','MXN','MYR','NGN','NOK','NZD','PHP','PKR','PLN','QAR','RON','RUB','SAR','SEK','SGD','THB','TRY','UAH','VND','ZAR'
]);

const fxStatuses=new Set(['fresh','stale','unavailable','not-required']);
const plainObject=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const positive=value=>typeof value==='number'&&Number.isFinite(value)&&value>0;
const nonNegative=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0;
const validTimestamp=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));

function exactKeys(value,keys){
 const actual=Object.keys(value);
 return actual.length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
}

function normalizeCard(value){
 if(!plainObject(value)||!exactKeys(value,['price','gold','bonus','monthly'])
  ||!positive(value.price)||!positive(value.gold)||!nonNegative(value.bonus)
  ||typeof value.monthly!=='boolean')throw Error('Phản hồi API không hợp lệ');
 return {price:value.price,gold:value.gold,bonus:value.bonus,monthly:value.monthly};
}

function normalizeFx(value,currency){
 if(!plainObject(value)||!fxStatuses.has(value.fxStatus)
  ||!(value.fxLastUpdatedAt===null||validTimestamp(value.fxLastUpdatedAt))){
  throw Error('Phản hồi API không hợp lệ');
 }
 const {fxStatus,vndPerUnit,fxLastUpdatedAt}=value;
 if(currency==='VND'){
  if(fxStatus!=='not-required'||vndPerUnit!==1||fxLastUpdatedAt!==null)throw Error('Phản hồi API không hợp lệ');
 }else if(fxStatus==='unavailable'){
  if(vndPerUnit!==null)throw Error('Phản hồi API không hợp lệ');
 }else if((fxStatus!=='fresh'&&fxStatus!=='stale')||!positive(vndPerUnit)||!validTimestamp(fxLastUpdatedAt)){
  throw Error('Phản hồi API không hợp lệ');
 }
 const fxEvidence=value.fxEvidence===null?null:plainObject(value.fxEvidence)?value.fxEvidence:null;
 return {fxStatus,vndPerUnit,fxLastUpdatedAt,fxEvidence};
}

export function normalizeGoldResponse(payload){
 if(!plainObject(payload)||payload.schemaVersion!==1||!validTimestamp(payload.observedAt)
  ||payload.source!=='official-static-json'||!plainObject(payload.offers)||!plainObject(payload.fx)
  ||!exactKeys(payload.offers,goldCurrencies)||!exactKeys(payload.fx,goldCurrencies)){
  throw Error('Phản hồi API không hợp lệ');
 }
 const offers={};
 const fx={};
 for(const currency of goldCurrencies){
  const cards=payload.offers[currency];
  if(!Array.isArray(cards)||cards.length!==10)throw Error('Phản hồi API không hợp lệ');
  offers[currency]=cards.map(normalizeCard);
  fx[currency]=normalizeFx(payload.fx[currency],currency);
 }
 if(!Array.isArray(payload.packages)||!payload.packages.length||payload.packages.some(item=>
  !plainObject(item)||!Number.isSafeInteger(item.packageVnd)||item.packageVnd<=0
  ||!plainObject(item.rate)||item.rate.VND!==item.packageVnd
  ||Object.values(item.rate).some(value=>!positive(value))
 ))throw Error('Thiếu dữ liệu giá gói hợp lệ.');
 return {schemaVersion:1,observedAt:payload.observedAt,source:payload.source,offers,fx,packages:payload.packages};
}

export function isValidGoldTarget(value){
 if(typeof value!=='string'&&typeof value!=='number')return false;
 const number=Number(value);
 return Number.isSafeInteger(number)&&number>0&&String(value).trim()!=='';
}

const cents=value=>Math.round(value*100);
const totalGold=card=>cents(card.gold+card.bonus);

function buildBasket(packages,currency,gold){
 const basket=[];
 let remaining=gold;
 for(const item of [...packages].sort((a,b)=>b.packageVnd-a.packageVnd)){
  if(!positive(item.rate[currency]))continue;
  const price=cents(item.rate[currency]);
  if(price<=0)continue;
  const count=Math.floor(remaining/price);
  if(count){
   basket.push({...item,count});
   remaining-=count*price;
  }
 }
 return {basket,remaining};
}

function gcd(a,b){
 while(b)[a,b]=[b,a%b];
 return a;
}

function cheapestTopUp(cards,required){
 const standard=cards.filter(card=>!card.monthly);
 const monthly=cards.filter(card=>card.monthly);
 const unit=standard.reduce((step,card)=>gcd(step,totalGold(card)),0);
 const limit=Math.ceil(required/unit);
 if(!unit||limit>1_000_000)return null;
 const cost=new Float64Array(limit+1).fill(Infinity);
 const choice=new Int32Array(limit+1).fill(-1);
 const steps=standard.map(card=>totalGold(card)/unit);
 cost[0]=0;
 for(let gold=1;gold<=limit;gold++){
  for(const [index,card] of standard.entries()){
   const candidate=cents(card.price)+cost[Math.max(0,gold-steps[index])];
   if(candidate<cost[gold]){
    cost[gold]=candidate;
    choice[gold]=index;
   }
  }
 }
 let best=null;
 for(let mask=0;mask<(1<<monthly.length);mask++){
  const included=monthly.filter((_,index)=>mask&(1<<index));
  const remaining=Math.max(0,Math.ceil((required-included.reduce((sum,card)=>sum+totalGold(card),0))/unit));
  const price=cost[remaining]+included.reduce((sum,card)=>sum+cents(card.price),0);
  if(!best||price<best.price)best={price,remaining,included};
 }
 const counts=new Map(best.included.map(card=>[card,1]));
 for(let remaining=best.remaining;remaining>0;){
  const index=choice[remaining];
  const card=standard[index];
  counts.set(card,(counts.get(card)??0)+1);
  remaining-=steps[index];
 }
 const parts=[...counts].map(([card,count])=>({...card,count}));
 return {
  price:best.price/100,
  gold:parts.reduce((sum,card)=>sum+cents(card.gold)*card.count,0)/100,
  bonus:parts.reduce((sum,card)=>sum+cents(card.bonus)*card.count,0)/100,
  parts
 };
}

export function rankGoldOffers(data,currency,target,visaPercent,includeMonthly=false){
 if(!data||!plainObject(data.offers)||!plainObject(data.fx)||!isValidGoldTarget(target)
  ||!isValidVisaPercent(visaPercent)||typeof includeMonthly!=='boolean')throw Error('Dữ liệu tính toán không hợp lệ');
 const wanted=Number(target);
 const feeRate=Number(visaPercent)/100;
 const baseFx=data.fx[currency];
 if(!positive(baseFx?.vndPerUnit))throw Error(`Không có tỷ giá cho ${currency}.`);
 const budgetVnd=wanted*baseFx.vndPerUnit*(1+feeRate);
 const sourceCard=data.offers[currency].filter(card=>card.price===wanted&&(!card.monthly||includeMonthly))
  .reduce((best,card)=>!best||totalGold(card)>totalGold(best)?card:best,null);
 const sourceGold=sourceCard?totalGold(sourceCard):cents(wanted);
 const {basket,remaining}=buildBasket(data.packages,currency,sourceGold);
 if(!basket.length)throw Error(`Không có gói trong price_v2.json khớp số Gold ${currency} đã nhập.`);
 const rows=goldCurrencies.map(currency=>{
  const state=data.fx[currency];
  const cards=data.offers[currency].filter(card=>includeMonthly||!card.monthly);
  const goldInBudget=positive(state.vndPerUnit)?Math.max(0,...cards
   .filter(card=>card.price*state.vndPerUnit*(1+feeRate)<=budgetVnd)
   .map(card=>card.gold+card.bonus)):null;
  const requiredGold=basket.every(item=>positive(item.rate[currency]))
   ?basket.reduce((sum,item)=>sum+cents(item.rate[currency])*item.count,0)/100:null;
  const details={currency,goldInBudget,requiredGold,...state};
  if(!positive(requiredGold)){
   return {...details,card:null,rankable:false,reason:'PACKAGE_PRICE_MISSING',
    missingPackages:basket.filter(item=>!positive(item.rate[currency])).map(item=>item.packageVnd)};
  }
  const card=cheapestTopUp(cards,cents(requiredGold));
  if(!card){
   return {...details,card:null,rankable:false,reason:'NO_ELIGIBLE_CARD'};
  }
  const goldTotal=card.gold+card.bonus;
  const surplusGold=goldTotal-requiredGold;
  if(state.fxStatus==='unavailable'){
   return {...details,card,goldTotal,surplusGold,rankable:false,reason:'FX_UNAVAILABLE'};
  }
  const beforeFeeVnd=card.price*state.vndPerUnit;
  const feeVnd=beforeFeeVnd*feeRate;
  return {...details,card,goldTotal,surplusGold,rankable:true,reason:null,beforeFeeVnd,feeVnd,totalVnd:beforeFeeVnd+feeVnd};
 }).sort((a,b)=>{
  if(a.rankable!==b.rankable)return a.rankable?-1:1;
  if(a.rankable&&a.totalVnd!==b.totalVnd)return a.totalVnd-b.totalVnd;
  return a.currency.localeCompare(b.currency,'en');
 });
 let rank=0;
 return {budgetVnd,basket,sourceGold:sourceGold/100,remainingGold:remaining/100,
  rows:rows.map(row=>({...row,rank:row.rankable?++rank:null,savingsVnd:row.rankable?budgetVnd-row.totalVnd:null}))};
}
