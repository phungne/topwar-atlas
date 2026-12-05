import type { HistoryRange } from '../application/topup';

export type Locale = 'vi-VN' | 'en-US';

const vi = {
  product: 'Topup Atlas', compare: 'So sánh giá', history: 'Lịch sử giá', admin: 'Bảng giá',
  gold: 'Chi phí Gold Blocks', language: 'Ngôn ngữ', compareTitle: 'Tìm phương án nạp phù hợp',
  compareIntro: 'So sánh chi phí theo gói, tỷ giá và phí Visa. Giá nạp thực tế có thể thay đổi.',
  refresh: 'Cập nhật giá', refreshing: 'Đang cập nhật…', retry: 'Thử lại', snapshot: 'Dữ liệu lúc',
  firstLoad: 'Bấm Cập nhật giá để xem dữ liệu đã ghi nhận gần nhất.',
  loadFailed: 'Không thể tải dữ liệu. Vui lòng thử lại.',
  refreshFailed: 'Cập nhật thất bại. Bảng vẫn hiển thị dữ liệu đã tải gần nhất.',
  notReady: 'Chưa có dữ liệu đã ghi nhận. Vui lòng thử lại sau.',
  networkError: 'Không kết nối được với máy chủ. Vui lòng thử lại.',
  package: 'Mệnh giá gói', visa: 'Phí Visa (%)', invalidVisa: 'Nhập số từ 0 đến 100.',
  ticketPrice: 'Giá mỗi phiếu Funtap (VND)', invalidTicket: 'Nhập số nguyên dương hợp lệ.',
  funtap: 'Giá Funtap', ticketCount: 'Số phiếu', funtapCost: 'Chi phí Funtap',
  rates: 'Xếp hạng chi phí', currency: 'Tiền tệ', price: 'Giá gốc', total: 'Tổng ước tính',
  difference: 'So với Funtap', fx: 'Tỷ giá', rateStatus: 'Trạng thái FX', rateTime: 'Cập nhật FX',
  source: 'Nguồn', beforeFee: 'Trước phí', fee: 'Phí', lowest: 'Thấp nhất',
  fresh: 'Mới', stale: 'Cũ', unavailable: 'Không khả dụng', noFx: 'Không cần FX',
  staleRates: 'Một số giá dùng tỷ giá cũ. Kiểm tra trạng thái và thời điểm từng dòng.',
  unavailableRates: 'Không thể tính tổng cho các phương án thiếu tỷ giá.',
  disclosure: 'Ước tính gồm phí Visa đã nhập, chưa gồm phí ngân hàng hoặc PayPal. Funtap tính theo giá mỗi phiếu. Giá thiếu có thể được ước tính theo gói chuẩn 235.000 VND.',
  historyTitle: 'So sánh biến động giá theo mệnh giá',
  historyIntro: 'Chọn khoảng thời gian, mệnh giá và một loại tiền tệ để theo dõi chi phí bằng VND.',
  today: 'Hôm nay', threeDays: '3 ngày', week: '1 tuần', month: '1 tháng', ranges: 'Khoảng thời gian',
  denominations: 'Mệnh giá theo dõi', channel: 'Tiền tệ thanh toán', selectSeries: 'Chọn ít nhất một mệnh giá.',
  noHistory: 'Chưa có dữ liệu trong khoảng thời gian này.', noQuotes: 'Không có giá khả dụng cho lựa chọn này.',
  historyGap: 'Khoảng trống thể hiện kỳ hoặc tỷ giá còn thiếu.',
  historyStale: 'Một số điểm sử dụng tỷ giá cũ.', historyFee: 'Biểu đồ sử dụng cùng mức phí Visa 5%.',
  loading: 'Đang tải…', adminTitle: 'Quản lý bảng giá',
  adminIntro: 'Sửa giá theo mệnh giá và tiền tệ. Lần ghi dữ liệu định kỳ tiếp theo sẽ dùng phiên bản mới.',
  login: 'Đăng nhập', logout: 'Đăng xuất', username: 'Tên đăng nhập', password: 'Mật khẩu',
  invalidLogin: 'Không đăng nhập được. Kiểm tra thông tin và thử lại.',
  unauthorized: 'Phiên đã hết hạn. Vui lòng đăng nhập lại.',
  forbidden: 'Tài khoản không có quyền thực hiện thao tác này.',
  save: 'Lưu phiên bản', saved: 'Đã lưu phiên bản bảng giá mới.', saving: 'Đang lưu…',
  invalidCatalog: 'Kiểm tra mã tiền tệ và giá trị. Giá phải là số dương và mỗi mã tiền chỉ xuất hiện một lần trong mỗi gói.',
  addCurrency: 'Thêm tiền tệ', remove: 'Xóa', actions: 'Thao tác',
  selectPackage: 'Chọn gói để chỉnh sửa', editNote: 'Thay đổi ở tất cả các gói sẽ được lưu cùng một phiên bản.',
  code: 'Mã tiền tệ', conflict: 'Bảng giá đã được cập nhật ở nơi khác. Tải phiên bản mới trước khi tiếp tục.',
  reloadCatalog: 'Tải lại bảng giá',
} as const;

type MessageKey = keyof typeof vi;
const en: Record<MessageKey, string> = {
  product: 'Topup Atlas', compare: 'Compare prices', history: 'Price history', admin: 'Price catalog',
  gold: 'Gold Blocks costs', language: 'Language', compareTitle: 'Find the best top-up option',
  compareIntro: 'Compare package costs, exchange rates, and Visa fees. Actual top-up prices may change.',
  refresh: 'Update prices', refreshing: 'Updating…', retry: 'Try again', snapshot: 'Snapshot at',
  firstLoad: 'Select Update prices to view the latest recorded snapshot.',
  loadFailed: 'Could not load data. Try again.',
  refreshFailed: 'Update failed. The table still shows the last loaded snapshot.',
  notReady: 'No snapshot is available yet. Try again later.',
  networkError: 'Could not connect to the server. Try again.',
  package: 'Package value', visa: 'Visa fee (%)', invalidVisa: 'Enter a number from 0 to 100.',
  ticketPrice: 'Funtap ticket price (VND)', invalidTicket: 'Enter a valid positive integer.',
  funtap: 'Funtap prices', ticketCount: 'Tickets', funtapCost: 'Funtap cost',
  rates: 'Cost ranking', currency: 'Currency', price: 'Native price', total: 'Estimated total',
  difference: 'vs Funtap', fx: 'Exchange rate', rateStatus: 'FX status', rateTime: 'FX updated',
  source: 'Source', beforeFee: 'Before fees', fee: 'Fee', lowest: 'Lowest',
  fresh: 'Fresh', stale: 'Stale', unavailable: 'Unavailable', noFx: 'FX not required',
  staleRates: 'Some prices use stale rates. Check the status and timestamp for each row.',
  unavailableRates: 'Options without an exchange rate have no estimated total.',
  disclosure: 'Estimates include the entered Visa fee, excluding bank and PayPal fees. Funtap uses the ticket price. Missing package prices may be estimated from the 235,000 VND reference package.',
  historyTitle: 'Compare prices over time',
  historyIntro: 'Choose a date range, package values, and a payment currency to track costs in VND.',
  today: 'Today', threeDays: '3 days', week: '1 week', month: '1 month', ranges: 'Date range',
  denominations: 'Tracked package values', channel: 'Payment currency', selectSeries: 'Select at least one package.',
  noHistory: 'There are no snapshots in this date range.', noQuotes: 'No prices are available for this selection.',
  historyGap: 'Gaps indicate missing snapshots or exchange rates.',
  historyStale: 'Some points use stale exchange rates.', historyFee: 'The chart uses a fixed 5% Visa fee.',
  loading: 'Loading…', adminTitle: 'Manage the price catalog',
  adminIntro: 'Edit prices by package and currency. The next scheduled snapshot will use the new version.',
  login: 'Sign in', logout: 'Sign out', username: 'Username', password: 'Password',
  invalidLogin: 'Could not sign in. Check the credentials and try again.',
  unauthorized: 'Your session expired. Sign in again.',
  forbidden: 'This account does not have permission to make this change.',
  save: 'Save version', saved: 'Price catalog version saved.', saving: 'Saving…',
  invalidCatalog: 'Check currency codes and prices. Amounts must be positive and each currency can appear only once per package.',
  addCurrency: 'Add currency', remove: 'Remove', actions: 'Actions',
  selectPackage: 'Select a package to edit', editNote: 'Changes across all packages are saved together in one version.',
  code: 'Currency code', conflict: 'The catalog changed elsewhere. Reload the latest version before continuing.',
  reloadCatalog: 'Reload catalog',
};
const labels: Record<HistoryRange, MessageKey> = { today: 'today', '3d': 'threeDays', '1w': 'week', '1m': 'month' };
export const timeZone = 'Asia/Ho_Chi_Minh';

export function createI18n(locale: Locale) {
  const selected = locale === 'vi-VN' ? vi : en;
  const t = (key: MessageKey): string => selected[key] ?? vi[key];
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency: 'VND' });
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 8 });
  const percent = new Intl.NumberFormat(locale, { style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: 2 });
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone });
  const chartDate = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone });
  return { t, money, number, percent, date, chartDate, rangeLabel: (range: HistoryRange) => t(labels[range]) };
}

export type I18n = ReturnType<typeof createI18n>;
