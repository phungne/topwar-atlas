import {
 goldCurrencies,
 isValidGoldTarget,
 isValidVisaPercent,
 normalizeGoldResponse,
 rankGoldOffers
} from './gold-engine.mjs';

const $=id=>document.getElementById(id);
if(new URLSearchParams(location.search).get('embedded')==='1'){
 document.body.classList.add('embedded');
 document.querySelector('.page-nav').hidden=true;
}
let currentData=null;
let requestInFlight=false;
let refreshFailure=null;

function element(tag,className,text){
 const node=document.createElement(tag);
 if(className)node.className=className;
 if(text!==undefined)node.textContent=String(text);
 return node;
}

function formatNumber(value,maximumFractionDigits=8){
 return typeof value==='number'&&Number.isFinite(value)
  ?new Intl.NumberFormat('vi-VN',{maximumFractionDigits}).format(value):'—';
}

function formatVnd(value){
 return typeof value==='number'&&Number.isFinite(value)
  ?new Intl.NumberFormat('vi-VN',{style:'currency',currency:'VND',maximumFractionDigits:0}).format(value):'—';
}

function formatTime(value){
 if(typeof value!=='string')return '—';
 const date=new Date(value);
 if(!Number.isFinite(date.getTime()))return '—';
 return new Intl.DateTimeFormat('vi-VN',{
  year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',
  timeZone:'Asia/Ho_Chi_Minh',timeZoneName:'longOffset'
 }).format(date);
}

function setStatus(kind,text){
 $('status').className=`status ${kind||''}`.trim();
 $('status-text').textContent=text;
}

function setBusy(){
 $('loading').hidden=currentData!==null||!requestInFlight;
 $('loading').setAttribute('aria-busy',String(requestInFlight&&currentData===null));
 $('refresh').disabled=requestInFlight;
}

function reasonLabel(reason){
 if(reason==='PACKAGE_PRICE_MISSING')return 'Thiếu giá gói trong price_v2.json.';
 if(reason==='NO_ELIGIBLE_CARD')return 'Không tính được tổ hợp nạp đủ Gold.';
 if(reason==='FX_UNAVAILABLE')return 'Không có tỷ giá VND hợp lệ.';
 return '';
}

function fxLabel(row){
 if(row.fxStatus==='fresh')return 'Mới';
 if(row.fxStatus==='stale')return 'Cũ';
 if(row.fxStatus==='not-required')return 'Không cần FX';
 return row.reason==='NO_ELIGIBLE_CARD'?'—':'Không khả dụng';
}

function renderRow(row){
 const tr=element('tr',`${row.rank===1?'best ':''}${row.rankable?'':'unrankable'}`.trim());
 const rank=element('td','gold-rank',row.rank??'—');
 const code=element('th','gold-code',row.currency);code.scope='row';
 const budgetGold=element('td','numeric',formatNumber(row.goldInBudget));
 if(!row.card){
  const reason=element('span','reason',row.missingPackages
   ?`Thiếu giá ${row.currency} trong price_v2.json cho gói ${row.missingPackages.map(formatVnd).join(', ')}.`
   :reasonLabel(row.reason));
  tr.append(rank,code,budgetGold,element('td','numeric','—'),element('td','gold-composition','—'),
   element('td','numeric','—'),element('td','numeric','—'),element('td','gold-total'));
  tr.lastChild.append(reason);
  tr.append(element('td',null,'—'),element('td','fx-detail','—'));
  return tr;
 }
 const composition=element('td','gold-composition');
 composition.append(element('strong',null,`${formatNumber(row.card.gold)} + ${formatNumber(row.card.bonus)}`));
 composition.append(element('small',null,`Tổng ${formatNumber(row.goldTotal)} • dư ${formatNumber(row.surplusGold)} Gold${row.card.monthly?' • mức tháng':''}`));
 composition.append(element('small',null,`Giỏ gói cần ${formatNumber(row.requiredGold)} Gold`));
 const topUp=element('td','fx-detail',`${formatNumber(row.card.price)} ${row.currency}`);
 topUp.append(element('small',null,row.card.parts.map(part=>
  `${part.count} × ${formatNumber(part.price)}${part.monthly?' (+110%)':''}`).join(' + ')));
 const total=element('td','gold-total',row.rankable?formatVnd(row.totalVnd):'');
 if(!row.rankable)total.append(element('span','reason',reasonLabel(row.reason)));
 if(row.rankable)total.append(element('small','reason',row.savingsVnd>0
  ?`Tiết kiệm ${formatVnd(row.savingsVnd)}`
  :row.savingsVnd<0?`Cao hơn ${formatVnd(-row.savingsVnd)}`:'Bằng ngân sách'));
 const fx=element('td','fx-detail');
 const badge=element('span',`badge${row.fxStatus==='stale'?' stale':''}`,fxLabel(row));
 fx.append(badge);
 if(row.fxStatus==='fresh'||row.fxStatus==='stale'){
  fx.append(element('small',null,`${formatNumber(row.vndPerUnit)} VND / ${row.currency}`));
 }
 const evidence=element('td','fx-detail');
 const source=row.fxEvidence?.selectedProvider??(row.currency==='VND'?'Nội tệ':'—');
 evidence.append(element('span',null,source));
 evidence.append(element('small',null,formatTime(row.fxLastUpdatedAt)));
 tr.append(rank,code,budgetGold,topUp,composition,
  element('td','numeric',row.rankable?formatVnd(row.beforeFeeVnd):'—'),
  element('td','numeric',row.rankable?`+${formatVnd(row.feeVnd)}`:'—'),total,fx,evidence);
 return tr;
}

function render(){
 const targetInput=$('gold-target');
 const visaInput=$('visa-percent');
 const targetValid=isValidGoldTarget(targetInput.value)&&targetInput.validity.valid;
 const visaValid=isValidVisaPercent(visaInput.value)&&visaInput.validity.valid;
 targetInput.setAttribute('aria-invalid',String(!targetValid));
 visaInput.setAttribute('aria-invalid',String(!visaValid));
 $('target-error').hidden=targetValid;
 $('visa-error').hidden=visaValid;
 if(!targetValid||!visaValid){
  $('results').hidden=true;
  setStatus('error','Chưa thể xếp hạng: hãy sửa các giá trị không hợp lệ.');
  return;
 }
 if(!currentData)return;
 const currency=$('gold-currency').value;
 let result;
 try{
  result=rankGoldOffers(currentData,currency,Number(targetInput.value),Number(visaInput.value),$('include-monthly').checked);
 }catch(error){
  $('results').hidden=true;
  setStatus('error',error.message);
  return;
 }
 const {rows,budgetVnd,basket,sourceGold,remainingGold}=result;
 const packageList=basket.map(item=>`${item.count} × ${formatVnd(item.packageVnd)}`).join(' + ');
 $('gold-summary').textContent=`Ngân sách ${formatVnd(budgetVnd)} sau phí. ${formatNumber(sourceGold)} Gold ${currency} mua được ${packageList}, còn ${formatNumber(remainingGold)} Gold.`;
 const body=$('gold-rows');body.replaceChildren(...rows.map(renderRow));
 $('results').hidden=false;
 const ranked=rows.filter(row=>row.rankable).length;
 const noCard=rows.filter(row=>row.reason==='NO_ELIGIBLE_CARD').length;
 const noFx=rows.filter(row=>row.reason==='FX_UNAVAILABLE').length;
 const stale=rows.filter(row=>row.rankable&&row.fxStatus==='stale').length;
 if(refreshFailure)setStatus('error',`${refreshFailure} Đang hiển thị dữ liệu thành công gần nhất.`);
 else if(stale)setStatus('warn',`Đã xếp hạng ${ranked}/41 tiền tệ; ${stale} kết quả dùng tỷ giá cũ, ${noCard} không có mức nạp phù hợp, ${noFx} thiếu FX.`);
 else setStatus('',`Đã xếp hạng ${ranked}/41 tiền tệ; ${noCard} không có mức nạp phù hợp, ${noFx} thiếu FX.`);
}

function apiErrorMessage(body,status){
 const code=body?.errorCode??body?.error?.code;
 if(code==='PRICE_DATA_UNAVAILABLE')return 'Thiếu dữ liệu giá gói hợp lệ trong price_v2.json.';
 if(code==='GOLD_DATA_UNAVAILABLE')return 'Dữ liệu giá Gold chưa sẵn sàng hoặc không hợp lệ.';
 if(status>=500)return 'Máy chủ hoặc nguồn tỷ giá tạm thời không khả dụng.';
 return 'Không thể tải dữ liệu hợp lệ.';
}

function apiV2Data(body){
 const fields=['errorCode','errorMessage','error3rdParty','error3rdMsg'];
 if(!body||typeof body!=='object'||Array.isArray(body)||!Object.hasOwn(body,'data')
   ||fields.some(field=>!Object.hasOwn(body,field)
    ||(body[field]!==null&&typeof body[field]!=='string'))){
  throw Error('INVALID_RESPONSE');
 }
 if(typeof body.errorCode==='string'){
  throw Object.assign(Error(body.errorCode),{apiFailure:true});
 }
 if(fields.slice(1).some(field=>body[field]!==null))throw Error('INVALID_RESPONSE');
 return body.data;
}

async function refresh(){
 if(requestInFlight)return;
 requestInFlight=true;
 $('error').hidden=true;
 setStatus(currentData?'warn':'',currentData?'Đang cập nhật; kết quả hiện tại vẫn được giữ lại.':'Đang tải giá Gold và tỷ giá…');
 setBusy();
 try{
  const response=await fetch('/api/v2/gold-prices',{
   method:'POST',headers:{Accept:'application/json','Content-Type':'application/json'},
   body:JSON.stringify({data:{},errorCode:null,errorMessage:null,error3rdParty:null,error3rdMsg:null}),
   cache:'no-store'
  });
  const body=await response.json().catch(()=>null);
  let payload;
  try{payload=apiV2Data(body);}
  catch(error){
   if(error?.apiFailure)throw Object.assign(Error(apiErrorMessage(body,response.status)),{apiFailure:true});
   throw error;
  }
  if(!response.ok)throw Object.assign(Error(apiErrorMessage(body,response.status)),{apiFailure:true});
  currentData=normalizeGoldResponse(payload);
  refreshFailure=null;
  $('source-date').textContent=`Ghi nhận: ${formatTime(currentData.observedAt)}`;
  $('source-panel').hidden=false;
  render();
 }catch(error){
  const message=error?.apiFailure?error.message:
   error?.message==='INVALID_RESPONSE'||error?.message==='Phản hồi API không hợp lệ'
    ?'Phản hồi dữ liệu không đúng định dạng.':'Không thể kết nối để tải dữ liệu.';
  if(currentData){refreshFailure=message;render();}
  else{
   $('loading').hidden=true;$('loading').setAttribute('aria-busy','false');
   $('results').hidden=true;$('error').hidden=false;$('error-message').textContent=message;
   setStatus('error','Lỗi tải dữ liệu Gold');
  }
 }finally{requestInFlight=false;setBusy();}
}

for(const currency of goldCurrencies){
 const option=element('option',null,currency);
 option.value=currency;
 $('gold-currency').append(option);
}
$('gold-currency').value='UAH';
$('gold-form').addEventListener('submit',event=>{
 event.preventDefault();
 if(!$('gold-target').validity.valid||!isValidGoldTarget($('gold-target').value)
   ||!$('visa-percent').validity.valid||!isValidVisaPercent($('visa-percent').value)){
  render();
  return;
 }
 refresh();
});
$('retry').addEventListener('click',refresh);
