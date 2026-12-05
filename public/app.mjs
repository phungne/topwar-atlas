import {
 calculatePaymentEstimates,
 isValidVisaPercent,
 normalizePaymentEstimateResponse,
 selectPaymentPackage
} from './engine.mjs';

const $=id=>document.getElementById(id);
const POLL_INTERVAL_MS=30_000;
const FUNTAP_PACKAGES=new Map([
 [26000,192],[52000,384],[104000,800],[131000,960],
 [235000,1920],[529000,4096],[1299000,10496],[2649000,20736]
]);
const COUNTRY_BY_CURRENCY=Object.freeze({
 HRK:'Croatia',CHF:'Thụy Sĩ',MXN:'Mexico',QAR:'Qatar',KZT:'Kazakhstan',
 SAR:'Ả Rập Xê Út',CLP:'Chile',ZAR:'Nam Phi',INR:'Ấn Độ',VND:'Việt Nam',
 CNY:'Trung Quốc',THB:'Thái Lan',AUD:'Úc',KRW:'Hàn Quốc',ILS:'Israel',
 JPY:'Nhật Bản',PLN:'Ba Lan',GBP:'Vương quốc Anh',IDR:'Indonesia',HUF:'Hungary',
 PHP:'Philippines',TRY:'Thổ Nhĩ Kỳ',RUB:'Nga',JOD:'Jordan',HKD:'Hồng Kông',
 TWD:'Đài Loan',AED:'Các Tiểu vương quốc Ả Rập Thống nhất',EUR:'Khu vực đồng Euro',
 DKK:'Đan Mạch',USD:'Hoa Kỳ',CAD:'Canada',MYR:'Malaysia',MMK:'Myanmar',
 NOK:'Na Uy',EGP:'Ai Cập',RON:'Romania',SGD:'Singapore',NGN:'Nigeria',
 CZK:'Séc',PKR:'Pakistan',SEK:'Thụy Điển',NZD:'New Zealand',BRL:'Brazil',UAH:'Ukraine'
});
let currentData=null;
let requestInFlight=false;
let refreshFailure=null;

function formatVnd(value){
 if(typeof value!=='number'||!Number.isFinite(value))return '—';
 return new Intl.NumberFormat('vi-VN',{style:'currency',currency:'VND',maximumFractionDigits:0}).format(value);
}

function formatAmount(value,currency){
 if(typeof value!=='number'||!Number.isFinite(value))return '—';
 const amount=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:8}).format(value);
 return currency?`${amount} ${currency}`:amount;
}

function formatTimestamp(value){
 if(typeof value!=='string')return 'Không có thời điểm cập nhật';
 const date=new Date(value);
 if(!Number.isFinite(date.getTime()))return value;
 return new Intl.DateTimeFormat('vi-VN',{
  year:'numeric',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',second:'2-digit',
  timeZone:'Asia/Ho_Chi_Minh',timeZoneName:'longOffset'
 }).format(date);
}

function element(tag,className,text){
 const node=document.createElement(tag);
 if(className)node.className=className;
 if(text!==undefined)node.textContent=String(text);
 return node;
}

function setStatus(kind,text){
 const status=$('status');
 status.className=`status ${kind||''}`.trim();
 $('status-text').textContent=text;
}

function setBusy(){
 $('loading').hidden=currentData!==null||!requestInFlight;
 $('loading').setAttribute('aria-busy',String(requestInFlight&&currentData===null));
 $('refresh').disabled=requestInFlight;
}

function countryLabel(currency){
 return Object.prototype.hasOwnProperty.call(COUNTRY_BY_CURRENCY,currency)
  ?COUNTRY_BY_CURRENCY[currency]
  :'Không xác định';
}

function renderBreakdown(option,visaPercent){
 const cell=element('td','cost-breakdown');
 if(option.estimateVnd===null){
  cell.textContent='Chưa thể ước tính phí và tổng tiền.';
  return cell;
 }
 const beforeFee=option.nativeAmount*option.vndPerUnit;
 cell.append(
  element('div',null,`Trước phí: ${formatVnd(beforeFee)}`),
  element('div',null,`Phí Visa: +${formatVnd(beforeFee*(visaPercent/100))}`)
 );
 if(option.fxStatus==='stale')cell.append(element('div',null,'Dùng tỷ giá hợp lệ gần nhất.'));
 return cell;
}

function statusLabel(status){
 if(status==='fresh')return 'Mới';
 if(status==='stale')return 'Cũ';
 if(status==='unavailable')return 'Không khả dụng';
 return 'Không cần FX';
}

function renderEstimateCell(option){
 const cell=element('td','estimate');
 if(option.estimateVnd===null){
  cell.append(element('strong',null,'Không có ước tính'));
  cell.append(element('small',null,'Không đủ tỷ giá hợp lệ'));
 }else{
  cell.append(element('strong',null,formatVnd(option.estimateVnd)));
 }
 return cell;
}

function renderOptionRow(option,isBest,visaPercent,funtapTotal){
 const row=element('tr',`comparison-row${isBest?' best':''}`);
 const currency=element('th','currency-code',option.currency);
 currency.scope='row';
 const source=option.vndPerUnit===null?null:option.fxEvidence?.selectedProvider;
 const rate=option.vndPerUnit===null?'—':`${formatAmount(option.vndPerUnit,'VND')} / ${option.currency}`;
 const updatedAt=option.fxLastUpdatedAt?formatTimestamp(option.fxLastUpdatedAt):'—';
 const status=element('td','fx-status');
 status.append(element('span',`badge${option.fxStatus==='stale'?' stale':''}`,statusLabel(option.fxStatus)));
 row.append(
  currency,
  element('td','country-name',countryLabel(option.currency)),
  element('td','native-price',formatAmount(option.nativeAmount)),
  renderEstimateCell(option),
  element('td','funtap-difference',formatFuntapDifference(option.estimateVnd,funtapTotal)),
  renderBreakdown(option,visaPercent),
  status,
  element('td','fx-updated',updatedAt),
  element('td','fx-rate',rate),
  element('td','fx-source',source??'—')
 );
 return row;
}

function renderFuntapPrices(selectedPackage){
 const input=$('funtap-price');
 const unitPrice=input.valueAsNumber;
 const valid=input.validity.valid&&Number.isSafeInteger(unitPrice*20736);
 input.setAttribute('aria-invalid',String(!valid));
 $('funtap-error').hidden=valid;
 const body=$('funtap-prices');
 body.replaceChildren();
 for(const [packageVnd,tickets] of FUNTAP_PACKAGES){
  const row=element('tr',packageVnd===selectedPackage?'selected-package':null);
  const label=element('th');
  label.scope='row';
  const button=element('button','funtap-package-button',formatVnd(packageVnd));
  button.type='button';
  button.setAttribute('aria-pressed',String(packageVnd===selectedPackage));
  label.append(button);
  row.addEventListener('click',()=>{
   const restoreFocus=document.activeElement===button;
   $('package-vnd').value=String(packageVnd);
   updateResults();
   if(restoreFocus)body.querySelector('.selected-package button')?.focus({preventScroll:true});
  });
  row.append(label,element('td',null,formatAmount(tickets)),element('td',null,valid?formatVnd(tickets*unitPrice):'—'));
  body.append(row);
 }
 return valid?unitPrice:null;
}

const differenceFormatter=new Intl.NumberFormat('vi-VN',{
 style:'percent',maximumFractionDigits:2,signDisplay:'exceptZero'
});

function formatFuntapDifference(estimate,funtapTotal){
 if(estimate===null||funtapTotal===null)return '—';
 return differenceFormatter.format((estimate-funtapTotal)/funtapTotal);
}

function renderFuntapRow(tickets,unitPrice,total){
 const row=element('tr','comparison-row funtap-row');
 const label=element('th','currency-code','Funtap');
 label.scope='row';
 row.append(label,element('td',null,'Việt Nam'),element('td','native-price',formatAmount(total)),
  renderEstimateCell({estimateVnd:total}),
  element('td','funtap-difference','0%'),
  element('td','cost-breakdown',`${formatAmount(tickets)} phiếu × ${formatVnd(unitPrice)}`),
  element('td',null,'Không cần FX'),element('td',null,'—'),element('td',null,'—'),element('td',null,'Funtap'));
 return row;
}

function renderOptionsTable(packageData,visaPercent,funtapUnitPrice){
 const wrapper=element('div','comparison-table-wrap');
 wrapper.tabIndex=0;
 wrapper.setAttribute('aria-label',`Bảng so sánh phương án cho gói ${formatVnd(packageData.packageVnd)}`);
 const table=element('table','comparison-table');
 table.setAttribute('aria-label',`So sánh chi phí cho gói ${formatVnd(packageData.packageVnd)}`);
 const head=element('thead');
 const headerRow=element('tr');
 for(const label of ['Mã Mệnh giá','Quốc gia','Giá gốc','Ước tính VND','So với Funtap','Cách tính','Trạng thái FX','Thời gian cập nhật','Tỷ giá quy đổi','Nguồn sử dụng']){
  const header=element('th',null,label);
  header.scope='col';
  if(label==='Ước tính VND'){
   header.append(element('small','visa-header-note',`Gồm ${visaPercent}% phí Visa, trừ Funtap`));
  }
  if(label==='So với Funtap'){
   header.className='funtap-difference';
   header.append(element('small','visa-header-note','+ cao hơn / − thấp hơn'));
  }
  headerRow.append(header);
 }
 head.append(headerRow);
 const body=element('tbody');
 const tickets=FUNTAP_PACKAGES.get(packageData.packageVnd);
 const funtapTotal=funtapUnitPrice!==null&&tickets!==undefined?tickets*funtapUnitPrice:null;
 const lowest=Math.min(funtapTotal??Infinity,packageData.options[0]?.estimateVnd??Infinity);
 let funtapInserted=false;
 for(const option of packageData.options){
  if(funtapTotal!==null&&!funtapInserted&&(option.estimateVnd===null||option.estimateVnd>=funtapTotal)){
   body.append(renderFuntapRow(tickets,funtapUnitPrice,funtapTotal));
   funtapInserted=true;
  }
  body.append(renderOptionRow(option,option.estimateVnd===lowest,visaPercent,funtapTotal));
 }
 if(funtapTotal!==null&&!funtapInserted)body.append(renderFuntapRow(tickets,funtapUnitPrice,funtapTotal));
 table.append(head,body);
 wrapper.append(table);
 return wrapper;
}

function renderPackages(data,visaPercent,funtapUnitPrice){
 const target=$('benchmarks');
 target.replaceChildren();
 const ranked=calculatePaymentEstimates(data.packages,visaPercent);
 for(const packageData of ranked){
  const section=element('section','benchmark');
  if(packageData.options.length===0){
   section.append(element('p','no-prices','Chưa có phương án tiền tệ cho gói này.'));
  }else{
   section.append(renderOptionsTable(packageData,visaPercent,funtapUnitPrice));
  }
  target.append(section);
 }
}

function refreshStatus(){
 if(refreshFailure){
  setStatus('error',`${refreshFailure} Hiển thị dữ liệu thành công gần nhất; sẽ tự thử lại.`);
  return;
 }
 const options=currentData.packages.flatMap(packageData=>packageData.options);
 const foreignOptions=options.filter(option=>option.currency!=='VND');
 const stale=options.filter(option=>option.fxStatus==='stale');
 const unavailable=options.filter(option=>option.fxStatus==='unavailable');
 if(foreignOptions.length>0&&unavailable.length===foreignOptions.length){
  setStatus('warn','Hiện không có tỷ giá FX hợp lệ cho bất kỳ tiền tệ nào ngoài VND; các lựa chọn đó không có ước tính.');
 }else if(stale.length){
  const times=[...new Set(stale.map(option=>formatTimestamp(option.fxLastUpdatedAt)))];
  setStatus('warn',`Đang dùng tỷ giá cũ; ước tính vẫn được xếp hạng. Cập nhật lần cuối: ${times.join('; ')}.`);
 }else if(unavailable.length){
  setStatus('warn','Một số lựa chọn chưa có tỷ giá hợp lệ nên không có ước tính cho các lựa chọn đó.');
 }else{
  setStatus('','Đã cập nhật dữ liệu. Ước tính được sắp xếp theo tổng VND chưa làm tròn.');
 }
}

function updateResults(){
 const input=$('visa-percent');
 const packageVnd=Number($('package-vnd').value);
 const funtapUnitPrice=renderFuntapPrices(packageVnd);
 const valid=isValidVisaPercent(input.value)&&input.validity.valid;
 input.setAttribute('aria-invalid',String(!valid));
 $('visa-error').hidden=valid;
 if(!valid){
  if(currentData)$('benchmarks').replaceChildren();
  setStatus('error','Chưa thể tính: hãy nhập phần trăm Visa từ 0 đến 100.');
  return;
 }
 if(!currentData)return;
 const selectedPackage=selectPaymentPackage(currentData.packages,packageVnd);
 renderPackages({packages:[selectedPackage]},Number(input.value),funtapUnitPrice);
 refreshStatus();
}

function apiErrorMessage(body,status){
 const code=body?.error?.code;
 if(code==='PRICE_DATA_UNAVAILABLE'||code==='PRICE_BENCHMARK_DATA_UNAVAILABLE'){
  return 'Dữ liệu giá gói chưa sẵn sàng hoặc không hợp lệ. Vui lòng thử lại sau.';
 }
 if(status>=500)return 'Máy chủ hoặc nguồn tỷ giá tạm thời không khả dụng. Vui lòng thử lại sau.';
 if(status===404)return 'Không tìm thấy dịch vụ ước tính giá.';
 return 'Không thể tải dữ liệu hợp lệ. Vui lòng thử lại.';
}

function showInitialError(message){
 $('error').hidden=false;
 $('error-message').textContent=message;
 $('loading').hidden=true;
 $('loading').setAttribute('aria-busy','false');
 $('benchmarks').replaceChildren();
 setStatus('error','Lỗi tải dữ liệu');
}

async function refresh(){
 if(requestInFlight)return;
 requestInFlight=true;
 $('error').hidden=true;
 if(currentData){
  setStatus('warn','Đang cập nhật dữ liệu; các ước tính hiện tại vẫn được giữ lại.');
 }else{
  setStatus('','Đang tải dữ liệu giá và tỷ giá…');
 }
 setBusy();
 try{
  const response=await fetch('/api/topwar-payment-estimates',{
   method:'GET',
   headers:{Accept:'application/json'},
   cache:'no-store'
  });
  const body=await response.json().catch(()=>null);
  if(!response.ok)throw Object.assign(new Error(apiErrorMessage(body,response.status)),{apiFailure:true});
  if(!body)throw Error('INVALID_RESPONSE');
  currentData=normalizePaymentEstimateResponse(body);
  refreshFailure=null;
  updateResults();
 }catch(error){
  const message=error?.apiFailure?error.message:
   error?.message==='INVALID_RESPONSE'||error instanceof Error&&error.message==='Phản hồi API không hợp lệ'
    ?'Phản hồi dữ liệu không đúng định dạng. Vui lòng thử lại sau.'
    :'Không thể kết nối để tải dữ liệu. Kiểm tra kết nối rồi thử lại.';
  if(currentData){
   refreshFailure=message;
   updateResults();
  }else{
   showInitialError(message);
  }
 }finally{
  requestInFlight=false;
  setBusy();
 }
}

$('visa-percent').addEventListener('input',updateResults);
$('package-vnd').addEventListener('change',updateResults);
$('funtap-price').addEventListener('input',updateResults);
renderFuntapPrices(Number($('package-vnd').value));
$('refresh').addEventListener('click',refresh);
$('retry').addEventListener('click',refresh);
window.setInterval(()=>{
 if(document.visibilityState==='visible')refresh();
},POLL_INTERVAL_MS);
refresh();
