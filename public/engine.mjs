export const BASE_CURRENCY = 'VND';
export const INVALID_PRICE_FILE = 'INVALID_PRICE_FILE';
export const currencies=['HRK','CHF','MXN','QAR','KZT','SAR','CLP','ZAR','INR',BASE_CURRENCY,'CNY','THB','AUD','KRW','ILS','JPY','PLN','GBP','IDR','HUF','PHP','TRY','RUB','JOD','HKD','TWD','AED','EUR','DKK','USD','CAD','MYR','MMK','NOK','EGP','RON','SGD','NGN','CZK','PKR','SEK','NZD','BRL','UAH'];
export const paymentFxStatuses=['fresh','stale','unavailable','not-required'];
export const PAYMENT_SCHEMA_VERSION = 2;
export const isPaymentFxStatus = value => paymentFxStatuses.includes(value);
export const BENCHMARK_VND = 235000;
export const DAILY_FX_CADENCE_MS = 86_400_000;
export const DAILY_FX_START_UTC_MS = 20 * 3_600_000;
export const DAILY_FX_WINDOW_MS = 3_600_000;

export const isCatalogRateAmount = amount =>
 Number.isFinite(amount) && amount > 0 && amount <= Number.MAX_SAFE_INTEGER;

const isCatalogRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function validatePrices(document, currencies) {
  const allowedCurrencies = new Set(currencies);
  const fail = field => {
    throw Object.assign(new Error(INVALID_PRICE_FILE), { code: INVALID_PRICE_FILE, field });
  };
  if (!Array.isArray(document) || document.length === 0) fail('packages');
  const packages = new Map();
  for (const [index, entry] of document.entries()) {
    const path = `packages.${index}`;
    if (!isCatalogRecord(entry) || Object.keys(entry).length !== 2 || !isCatalogRecord(entry.rate)) fail(path);
    if (!Number.isSafeInteger(entry.package) || entry.package <= 0 || packages.has(entry.package)) {
      fail(`${path}.package`);
    }
    const prices = new Map();
    for (const [currency, amount] of Object.entries(entry.rate)) {
      if (!allowedCurrencies.has(currency) || !isCatalogRateAmount(amount)) fail(`${path}.rate.${currency}`);
      prices.set(currency, amount);
    }
    if (prices.get(BASE_CURRENCY) !== entry.package) fail(`${path}.rate.VND`);
    if (entry.package === BENCHMARK_VND && prices.size !== currencies.length) fail(`${path}.rate`);
    packages.set(entry.package, prices);
  }
  if (!packages.has(BENCHMARK_VND)) fail('benchmark');
  const benchmark = packages.get(BENCHMARK_VND);
  for (const [denomination, prices] of packages) {
    for (const [currency, amount] of benchmark) {
      if (prices.has(currency)) continue;
      const derived = amount * (denomination / BENCHMARK_VND);
      if (!Number.isFinite(derived) || derived <= 0) fail(`packages.${denomination}.rate.${currency}`);
    }
  }
  return packages;
}

export function isDailyFxSnapshotStale(capturedAt, now) {
 const captured = Date.parse(capturedAt);
 if (!Number.isFinite(captured)) return true;
 const slot = Math.floor((captured - DAILY_FX_START_UTC_MS) / DAILY_FX_CADENCE_MS);
 const currentWindowEnd = (slot + 1) * DAILY_FX_CADENCE_MS + DAILY_FX_START_UTC_MS + DAILY_FX_WINDOW_MS;
 return now >= currentWindowEnd;
}
export function normalizeRates(rows,base){
 if(!Array.isArray(rows))throw Error('Phản hồi API không hợp lệ');
 const rates={[base]:{rate:1,date:null}};
 for(const r of rows){if(r.base===base&&currencies.includes(r.quote)&&Number.isFinite(r.rate)&&r.rate>0&&/^\d{4}-\d{2}-\d{2}$/.test(r.date??''))rates[r.quote]={rate:1/r.rate,date:r.date};}
 if(Object.keys(rates).length<2)throw Error('Không có tỷ giá hợp lệ');return rates;
}

export function isValidIsoDate(value){
 if(typeof value!=='string'||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value))return false;
 const [year,month,day]=value.split('-').map(Number);
 const date=new Date(Date.UTC(year,month-1,day));
 return date.getUTCFullYear()===year&&date.getUTCMonth()===month-1&&date.getUTCDate()===day;
}

export function localDateForMilli(milli, timeZone='Asia/Ho_Chi_Minh'){
 const n=typeof milli==='string'||typeof milli==='number'?Number(milli):NaN;
 if(!Number.isFinite(n))return null;
 return new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'})
  .format(new Date(n));
}

export function median(values){
 const sorted=values.filter(Number.isFinite).sort((a,b)=>a-b);
 if(!sorted.length)return null;
 const mid=Math.floor(sorted.length/2);
 return sorted.length%2?sorted[mid]:((sorted[mid-1]+sorted[mid])/2);
}

export function aggregateFxProviderValues(values){
 const out={};
 for(const [currency,providerValues] of Object.entries(values)){
  if(currency===BASE_CURRENCY){out[currency]={rate:1,sources:['native'],estimated:false};continue;}
  const valid=(Array.isArray(providerValues)?providerValues:[])
   .filter(v=>v&&Number.isFinite(v.rate)&&v.rate>0&&!v.stale)
   .map(v=>({name:v.provider||v.source||'unknown',rate:v.rate}));
  if(valid.length<2)continue;
  const rate=median(valid.map(v=>v.rate));
  if(rate===null)continue;
  const spread=Math.max(...valid.map(v=>v.rate))/rate-1;
  const agreement=spread<=0.005 && valid.every(v=>Math.abs(v.rate-rate)/rate<=0.005);
  if(!agreement)continue;
  out[currency]={rate,sources:[...new Set(valid.map(v=>v.name))],estimated:true};
 }
 return out;
}

function finitePositive(value){return typeof value==='number'&&Number.isFinite(value)&&value>0}

export function normalizeTopWarOffers(payload){
  if(!payload||typeof payload!=='object')return [];
  const source=Array.isArray(payload.offers)?payload.offers:[];
  if(!Array.isArray(source))return [];
  return source.map((raw,index)=>{
   const exchangeId=raw.exchangeId ?? null;
   const items=Array.isArray(raw.items)?raw.items:[];
   let nominal=raw.nominalVnd ?? null;
   if(!finitePositive(nominal)&&typeof nominal==='string')nominal=Number(nominal);
   let nativeCurrency=raw.native?.currency??null;
   let nativeAmount=raw.native?.amount??null;
   if(nativeCurrency)nativeCurrency=String(nativeCurrency).toUpperCase();
   if(typeof nativeAmount==='string')nativeAmount=Number(nativeAmount);
  if(!nativeCurrency&&finitePositive(nominal)){nativeCurrency=BASE_CURRENCY;nativeAmount=nominal;}
   return {exchangeId:String(exchangeId??''),name:raw.name??null,items,
    native:{currency:nativeCurrency,amount:nativeAmount,present:Boolean(nativeCurrency&&finitePositive(nativeAmount))},
    nominalVnd:finitePositive(nominal)?nominal:null,endTimeMilli:raw.endTimeMilli??null,
    observed:{
     buyNum:raw.buyNum??raw.observed?.buyNum??null,
     canBuyNum:raw.canBuyNum??raw.observed?.canBuyNum??null,
     timeType:raw.timeType??raw.observed?.timeType??null
   },index};
 }).filter(o=>o.exchangeId);
}

export function rankTopWarOffers(normalizedOffers,{date,fx,topWarStatus='fresh',fxStatus='fresh',calculatedAt=new Date().toISOString()}={}){
 const eligibleDate=isValidIsoDate(date)?date:null;
 const rankableSource=['fresh','cached'].includes(topWarStatus)&&['fresh','cached'].includes(fxStatus);
 const ranked=normalizedOffers.map(o=>{
  let reason=null,effectiveVnd=null,conversion={kind:'native',estimated:false,rate:null,sources:[],calculatedAt};
  if(!rankableSource)reason=topWarStatus==='stale'||fxStatus==='stale'?'SOURCE_STALE':'SOURCE_UNAVAILABLE';
  const endDate=localDateForMilli(o.endTimeMilli);
  if(!endDate)reason=reason??'INVALID_END_TIME';
  else if(!eligibleDate)reason=reason??'INVALID_DATE';
  else if(date<endDate||date===endDate){ } else reason=reason??'OFFER_EXPIRED';
  if(!reason&&o.native.present){
   if(o.native.currency===BASE_CURRENCY){
    effectiveVnd=o.native.amount;conversion={...conversion,kind:'native',estimated:false,rate:1,sources:['native']};
   }else{
    const fxValue=fx?.[o.native.currency];
    if(fxValue&&finitePositive(fxValue.rate)){effectiveVnd=o.native.amount*fxValue.rate;conversion={...conversion,kind:'native',estimated:true,rate:fxValue.rate,sources:fxValue.sources??[]};}
    else reason='MISSING_OR_DISAGREEING_FX';
   }
  }else if(!reason)reason='MISSING_NATIVE_AMOUNT';
  return {...o,effectiveVnd,conversion,rankable:reason===null,reason};
 });
 const list=ranked.sort((a,b)=>a.rankable&&b.rankable?(a.effectiveVnd-b.effectiveVnd):a.rankable?-1:b.rankable?1:(a.index-b.index));
 const winner=Math.min(...list.filter(o=>o.rankable).map(o=>o.effectiveVnd));
 const tied=Number.isFinite(winner)&&list.filter(o=>o.rankable).filter(o=>Math.abs(o.effectiveVnd-winner)<=1e-9).length>1;
 return {offers:list,tied};
}

const validTimestamp=value=>{
 if(typeof value!=='string')return false;
 const match=value.match(/^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/);
 return Boolean(match&&isValidIsoDate(`${match[1]}-${match[2]}-${match[3]}`)&&Number.isFinite(Date.parse(value)));
};
const plainObject=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
export const PAYMENT_EVIDENCE_PROVIDERS=Object.freeze(['Frankfurter','Open ER']);
export const PAYMENT_EVIDENCE_STATUSES=Object.freeze(['usable','error','missing','invalid','not-requested']);

function normalizePaymentFxEvidence(value){
 if(!plainObject(value))return null;
 const normalizeTimestamp=value=>validTimestamp(value)?value:null;
 const normalizeRate=value=>finitePositive(value)?value:null;
 const normalizeProvider=value=>PAYMENT_EVIDENCE_PROVIDERS.includes(value)?value:null;
 const providers=Array.isArray(value.providers)?value.providers.flatMap(provider=>{
  if(!plainObject(provider))return [];
  const name=normalizeProvider(provider.provider);
  if(!name||!PAYMENT_EVIDENCE_STATUSES.includes(provider.status))return [];
  return [{
   provider:name,
   status:provider.status,
   attemptedAt:normalizeTimestamp(provider.attemptedAt),
   completedAt:normalizeTimestamp(provider.completedAt),
   vndPerUnit:normalizeRate(provider.vndPerUnit)
  }];
 }):[];
 let lastUsable=null;
 if(plainObject(value.lastUsable)){
  const provider=normalizeProvider(value.lastUsable.provider);
  const vndPerUnit=normalizeRate(value.lastUsable.vndPerUnit);
  if(provider&&vndPerUnit){
   lastUsable={
    provider,
    attemptedAt:normalizeTimestamp(value.lastUsable.attemptedAt),
    completedAt:normalizeTimestamp(value.lastUsable.completedAt),
    vndPerUnit
   };
  }
 }
 return {
  selectedProvider:normalizeProvider(value.selectedProvider),
  providers,
  lastUsable
 };
}

function validatePaymentOption(value){
 if(!plainObject(value))throw Error('Phản hồi API không hợp lệ');
 const {currency,nativeAmount,fxStatus,vndPerUnit,fxLastUpdatedAt,fxEvidence}=value;
 if(!currencies.includes(currency)||!finitePositive(nativeAmount)
  ||!isPaymentFxStatus(fxStatus)
  ||!(fxLastUpdatedAt===null||validTimestamp(fxLastUpdatedAt))){
  throw Error('Phản hồi API không hợp lệ');
 }
 if(fxStatus==='not-required'){
  if(currency!==BASE_CURRENCY||vndPerUnit!==1||fxEvidence!==null)throw Error('Phản hồi API không hợp lệ');
 }else if(fxStatus==='unavailable'){
  if(currency===BASE_CURRENCY||vndPerUnit!==null)throw Error('Phản hồi API không hợp lệ');
 }else if(currency===BASE_CURRENCY||!finitePositive(vndPerUnit)||!validTimestamp(fxLastUpdatedAt)){
  throw Error('Phản hồi API không hợp lệ');
 }
 return {
  currency,nativeAmount,fxStatus,vndPerUnit,fxLastUpdatedAt,
  fxEvidence:normalizePaymentFxEvidence(fxEvidence)
 };
}

export function normalizePaymentEstimateResponse(payload){
 if(!plainObject(payload)||payload.schemaVersion!==PAYMENT_SCHEMA_VERSION||!validTimestamp(payload.generatedAt)
  ||!Array.isArray(payload.packages)||payload.packages.length===0){
  throw Error('Phản hồi API không hợp lệ');
 }
 const ids=new Set();
 const packageValues=new Set();
 const packages=payload.packages.map(value=>{
  if(!plainObject(value)||typeof value.packageId!=='string'||!value.packageId.trim()
   ||!finitePositive(value.packageVnd)||!Number.isInteger(value.packageVnd)
   ||!Array.isArray(value.options)||ids.has(value.packageId)||packageValues.has(value.packageVnd)){
   throw Error('Phản hồi API không hợp lệ');
  }
  ids.add(value.packageId);
  packageValues.add(value.packageVnd);
  if(value.options.length!==currencies.length)throw Error('Phản hồi API không hợp lệ');
  const seen=new Set();
  const options=value.options.map(option=>{
   const normalized=validatePaymentOption(option);
   if(seen.has(normalized.currency))throw Error('Phản hồi API không hợp lệ');
   seen.add(normalized.currency);
   return normalized;
  });
  if(currencies.some(currency=>!seen.has(currency)))throw Error('Phản hồi API không hợp lệ');
  const vnd=options.find(option=>option.currency===BASE_CURRENCY);
  if(vnd.nativeAmount!==value.packageVnd)throw Error('Phản hồi API không hợp lệ');
  return {packageId:value.packageId,packageVnd:value.packageVnd,options};
 });
 if(!packageValues.has(BENCHMARK_VND))throw Error('Phản hồi API không hợp lệ');
 return {schemaVersion:PAYMENT_SCHEMA_VERSION,generatedAt:payload.generatedAt,packages};
}

export function selectPaymentPackage(packages,selectedPackageVnd){
 if(!Array.isArray(packages)||!finitePositive(selectedPackageVnd)||!Number.isInteger(selectedPackageVnd)){
  throw Error('Dữ liệu chuẩn không hợp lệ');
 }
 const exact=packages.find(packageData=>packageData.packageVnd===selectedPackageVnd);
 if(exact)return exact;
 const benchmark=packages.find(packageData=>packageData.packageVnd===BENCHMARK_VND);
 if(!benchmark)throw Error('Dữ liệu chuẩn không hợp lệ');
 const scale=selectedPackageVnd/benchmark.packageVnd;
 return {
  ...benchmark,
  packageId:`package-${selectedPackageVnd}-vnd`,
  packageVnd:selectedPackageVnd,
  options:benchmark.options.map(option=>({
   ...option,
   nativeAmount:option.currency===BASE_CURRENCY?selectedPackageVnd:option.nativeAmount*scale
  }))
 };
}

export function isValidVisaPercent(value){
 if(typeof value!=='string'&&typeof value!=='number')return false;
 if(typeof value==='string'&&(value.trim()===''||! /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(value.trim())))return false;
 const percent=typeof value==='number'?value:Number(value);
 return Number.isFinite(percent)&&percent>=0&&percent<=100;
}

export function comparePaymentTotals(a, b, aKey, bKey, descending = false) {
 if (a === null && b !== null) return 1;
 if (a !== null && b === null) return -1;
 if (a !== null && b !== null && a !== b) return descending ? b - a : a - b;
 return aKey < bKey ? -1 : aKey > bKey ? 1 : 0;
}

export function calculatePaymentEstimates(packages,visaPercent){
 if(!isValidVisaPercent(visaPercent))throw Error('Phần trăm phí Visa phải từ 0 đến 100.');
 const percent=Number(visaPercent);
 if(!Array.isArray(packages))throw Error('Dữ liệu chuẩn không hợp lệ');
 return packages.map(packageData=>{
  const options=packageData.options.map(option=>{
   const rateAvailable=option.fxStatus==='not-required'||(
    (option.fxStatus==='fresh'||option.fxStatus==='stale')&&finitePositive(option.vndPerUnit)
   );
   const estimateVnd=rateAvailable?option.nativeAmount*option.vndPerUnit*(1+percent/100):null;
   return {...option,estimateVnd:Number.isFinite(estimateVnd)?estimateVnd:null};
  }).sort((a,b)=>comparePaymentTotals(a.estimateVnd,b.estimateVnd,a.currency,b.currency));
  return {...packageData,options};
 });
}
