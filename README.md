# Top War — ước tính chi phí thanh toán

Ứng dụng hiển thị giá trước phí của các package Top War tại 44 tiền tệ. Package
có dữ liệu riêng dùng đúng giá đã ghi nhận; package chưa có dữ liệu được ước
tính theo tỷ lệ từ package 235.000 VND. Giá sau đó được quy đổi sang VND bằng
Frankfurter (ưu tiên) hoặc Open ER (fallback), rồi
sắp xếp các ước tính khả dụng sau phí Visa. Phí Visa mặc định 5%, có thể chỉnh từ 0–100% và
chỉ được tính trong trình duyệt. Backend thu thập giá/tỷ giá theo lịch và lưu
snapshot. Bấm **Cập nhật giá** để tải snapshot mới nhất vào màn hình so sánh.
Lựa chọn không có tỷ giá hợp lệ vẫn hiển thị nhưng không
có ước tính. Ứng dụng chỉ cung cấp thông tin tham khảo, không thực hiện thanh
toán.

Yêu cầu Node.js >= 22.13 và pnpm 11.

## Chạy

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm start
```
Mở http://127.0.0.1:3000. Trang so sánh và lịch sử mở cho khách.
Màn hình quản lý bảng giá cần đăng nhập bằng tài khoản vận hành.

| Biến môi trường | Mục đích |
|---|---|
| `HOST`, `PORT` | Địa chỉ và cổng HTTP. Mặc định loopback và cổng 3000. |
| `GAME_TOPUP_DB` | Đường dẫn SQLite. Mặc định `data/game-topup.sqlite`. Dùng ổ lưu trữ bền vững nếu chạy trong container. |
| `GAME_TOPUP_REFRESH_MINUTES` | Khoảng thời gian giữa hai kỳ job, từ 5 đến 1440 phút. Mặc định 60. |
| `GAME_TOPUP_ADMIN_USER`, `GAME_TOPUP_ADMIN_PASSWORD` | Tài khoản vận hành và mật khẩu 12–1024 ký tự. Cấp qua cấu hình môi trường hoặc kho secret. Khi chưa cấu hình, chức năng đăng nhập không khả dụng. |
| `GAME_TOPUP_ORIGIN` | Origin công khai. Dùng HTTPS khi bật quản trị trên host ngoài loopback. |
| `GAME_TOPUP_TRUSTED_PROXY` | IP proxy tùy chọn. Proxy phải ghi đè `X-Forwarded-For` bằng một IP client duy nhất. |
| `GAME_TOPUP_LOG_RETENTION_DAYS` | Thời hạn giữ log, từ 1 đến 365 ngày. Mặc định 30. |

Giá cho mệnh giá có bản ghi khớp chính xác lấy từ bảng giá hiện hành. Gói chưa
có bản ghi dùng phép tính tỷ lệ từ gói 235.000 VND. Xem [hồ sơ migration](docs/features/game-topup-migration/README.md).

Người vận hành có quyền truy cập database có thể đọc nhật ký `access_events`
ở chế độ chỉ đọc. `source` lưu hostname referrer nếu có và `network` lưu
dải IP rút gọn. `session_id` dùng để đối soát các sự kiện, gồm đăng nhập và
chỉnh bảng giá.

## Cấu trúc
- `backend/`: runtime Node.js, job, SQLite và API. `server.mjs` là entry point tương thích.
- `frontend/`: React, TypeScript strict, TanStack Query/Router, Tailwind, MUI wrapper, Vite, Vitest và ESLint. Bản build được backend phục vụ từ `frontend/dist/`.
- `data/topwar.json`: catalog Top War do người vận hành cập nhật thủ công; ứng dụng không gọi API Top War.
- `data/price_v2.json`: giá trước phí theo package, với một giá tường minh cho mỗi mã tiền tệ.
- `data/price.json`: nguồn legacy được giữ lại để rollback code cũ; code hiện tại không đọc file này.
- `data/gold-prices.json`: catalog Gold Blocks tĩnh chính thức cho 41 tiền tệ, mỗi tiền tệ có 10 mức nạp.
- `public/index.html`, `public/style.css`: giao diện estimate trước migration.
- `public/gold.html`, `public/gold.css`, `public/gold.mjs`, `public/gold-engine.mjs`: trang so sánh Gold Blocks độc lập tại `/gold`.
- `public/app.mjs`: mã giao diện estimate trước migration.
- `public/engine.mjs`: kiểm tra response, tính estimate, chuẩn hóa tỷ giá và hỗ trợ các phép tính Top War.
- `test/payment-api.test.mjs`, `test/engine.test.mjs`: kiểm thử tích hợp API giá, `/api/rates` và Top War.
- `test/browser.py`: kiểm thử luồng trình duyệt.

## Cập nhật dữ liệu Top War thủ công

`data/topwar.json` là nguồn Top War duy nhất. Server không cần
`TOPWAR_DAILY_ENABLED`, `TOPWAR_USERTOKEN` hoặc credential Top War nào khác và
không gửi request đến host Top War. Các API tỷ giá Frankfurter/ECB hiện tại vẫn
được dùng cho offer không phải VND; luồng này độc lập với estimate package bên dưới.

File tối đa 1 MiB và có cấu trúc canonical sau:

```json
{
  "observedAt": "2026-12-02T04:22:00.000Z",
  "tasks": [],
  "cart": { "exchangeList": [], "expireList": [] },
  "exchangePayload": {
    "offers": [
      {
        "exchangeId": "81300552",
        "name": "Tên offer hoặc null",
        "items": [],
        "nominalVnd": 235000,
        "native": { "currency": "VND", "amount": 235000 },
        "endTimeMilli": 1798732799999,
        "buyNum": 0,
        "canBuyNum": 1,
        "timeType": 30
      }
    ]
  }
}
```

`observedAt` có thể bỏ qua hoặc đặt `null`; đây chỉ là thời điểm người vận hành
ghi nhận dữ liệu và không làm dữ liệu hết hạn sau 5 phút. Bốn mảng `tasks`,
`cart.exchangeList`, `cart.expireList` và `exchangePayload.offers` là bắt buộc.
Mỗi offer phải có đủ chín key trong ví dụ. `exchangeId`, `items` và
`endTimeMilli` không được null; `exchangeId` phải duy nhất. `name`, `nominalVnd`,
`native`, `buyNum`, `canBuyNum`, `timeType` có thể null, nhưng offer phải có ít
nhất một giá dương hợp lệ từ `nominalVnd` hoặc `native`. Field bổ sung được phép;
sai kiểu ở field đã biết làm toàn bộ file bị từ chối.

Để cập nhật an toàn, không sửa trực tiếp file đang chạy. Hãy ghi JSON hoàn chỉnh
vào một file tạm cùng thư mục, rồi đổi tên nguyên tử sang `data/topwar.json`:

```sh
cp /đường/dẫn/topwar-moi.json data/topwar.json.tmp
mv data/topwar.json.tmp data/topwar.json
```

Server kiểm tra metadata file ở mỗi request dashboard và chỉ đọc/validate lại
khi file đổi. Vì trình duyệt kiểm tra mỗi 60 giây, bản mới xuất hiện chậm nhất ở
lần kiểm tra tiếp theo; nút làm mới có thể nhận bản mới sớm hơn. Nếu lần tải đầu
không hợp lệ, API trả `503 TOPWAR_MANUAL_DATA_UNAVAILABLE`. Nếu process đã tải
một bản hợp lệ rồi mà bản cập nhật mới lỗi, API tiếp tục dùng last-known-good với
`topWar.status: "cached"`, `source: "manual-json"` và `fallback: true`. Fallback
chỉ nằm trong bộ nhớ và mất khi restart. Log chỉ ghi nhóm lỗi validation, không
ghi path, nội dung file hoặc payload offer.

## Dữ liệu giá và API ước tính

`data/price_v2.json` là dữ liệu khởi tạo bảng giá. Sau khi khởi tạo, dùng màn
hình quản trị để tạo phiên bản bảng giá mới trong SQLite.
Root là một mảng không rỗng gồm các entry có dạng `{"package": 235000,
"rate": {"VND": 235000, ...}}`. `package` phải là số nguyên dương duy nhất;
entry 235.000 VND là mốc dự phòng bắt buộc và phải có đủ 44 mã tiền tệ.
Các gói khác có thể thiếu giá ngoại tệ. Mỗi giá được khai báo phải là số dương
hữu hạn, dùng mã tiền tệ được hỗ trợ và `rate.VND` phải bằng `package`.
Nếu thiếu giá cho một mã, server lấy giá của mã đó ở gói 235.000 VND nhân
với `package / 235000`. Một entry hoặc giá sai làm toàn bộ snapshot không hợp lệ.

Backend kiểm tra toàn bộ document trước khi lưu phiên bản mới. Job định kỳ lấy
bảng giá đang có hiệu lực và tỷ giá để tạo snapshot. Khi mở trang so sánh,
bấm **Cập nhật giá** để đọc snapshot đã ghi thành công. Trang lịch sử đọc các
snapshot sẵn có theo khoảng thời gian đã chọn.

`GET /api/topwar-payment-estimates` trả `Cache-Control: no-store` và payload
`schemaVersion: 2` có `generatedAt` cùng toàn bộ package explicit trong mảng
`packages`. Mỗi package có `packageId: "package-<package>-vnd"`, `packageVnd`
cùng 44 lựa chọn tiền tệ, bao gồm giá đã tính dự phòng. Mỗi option chứa `currency`, `nativeAmount`, `fxStatus`, `vndPerUnit`,
`fxLastUpdatedAt` và `fxEvidence`. VND có trạng thái `not-required` và tỷ giá
1; tiền tệ khác có trạng thái `fresh`, `stale` hoặc `unavailable`. Khi không
có tỷ giá dùng được, option vẫn được trả về với `vndPerUnit: null`; không tạo
tỷ giá mặc định hoặc ước tính giả. Visa percentage chỉ được tính ở trình
duyệt và không gửi lên server. Trình duyệt ưu tiên package khớp chính xác.
Nếu package được chọn không có trong response, giá ngoại tệ được scale từ
entry 235.000 theo `nativeAmount × selectedPackage / 235000`; VND luôn bằng
package được chọn.

Estimate dùng Frankfurter làm nguồn chính với batch EUR-base. Chỉ khi một mã
tiền tệ thiếu tỷ giá, tỷ giá không hợp lệ hoặc request Frankfurter lỗi thì
server gọi đúng một batch Open ER tại
`https://open.er-api.com/v6/latest/EUR` cho các mã cần fallback. Mỗi rate phải
là số dương hữu hạn; Open ER còn phải trả `result: "success"` và
`base_code: "EUR"`. Tỷ giá quy đổi là `rates.VND / rates[target]`. Tỷ giá EUR
là 1 theo base EUR; VND luôn là 1:1 và không cần provider. Mã có rate hợp lệ
từ Frankfurter không gọi Open ER.

API làm mới không thường xuyên hơn năm phút, tính từ lúc bắt đầu lần thử gần
nhất, bất kể kết quả. Request trước thời điểm đó không gọi provider; request
đến khi đủ năm phút sẽ khởi chạy lần thử mới, còn các request đồng thời dùng
chung lần thử đang chạy. Cache và last-good theo từng currency chỉ nằm trong
bộ nhớ process. Nếu refresh thất bại, rate cuối cùng vẫn được giữ và đánh dấu
`stale` không giới hạn thời gian cho đến khi được thay thế hoặc process restart.
Nếu chưa từng có rate dùng được, option vẫn hiện với `unavailable` và không
có ước tính. `fxEvidence` ghi provider được chọn, trạng thái (`usable`,
`error`, `missing`, `invalid`, `not-requested`), thời điểm thử/hoàn tất và
rate quy đổi cho từng provider; khi stale, `lastUsable` ghi provider/rate/thời
điểm của rate cuối cùng. Evidence của estimate route không có dữ liệu ECB,
agreement hoặc median.

Estimate API giữ GET/no-store. Visa percentage chỉ được tính trong trình
duyệt. Route hiện **không được bảo vệ bằng xác thực hoặc access control**;
giới hạn truy cập cho client bên ngoài được hoãn sang công việc riêng và chưa
được triển khai. Không thay đổi hành vi riêng của `/api/rates`,
`/api/topwar-cheapest-daily` hoặc `data/topwar.json`.

`data/price.json` cũ không còn được đọc nhưng được giữ trong release để rollback.
Khi rollback, khôi phục đồng thời backend/frontend cũ; backend cũ sẽ tiếp tục đọc
`data/price.json`. Không đổi riêng schema dữ liệu mà giữ code mới.

## Dữ liệu và API Gold Blocks

Mở `/gold`, chọn tiền tệ, nhập số Gold và bấm **Tính toán**. Số tiền
đã nhập được đổi sang ngân sách VND sau phí Visa. Bảng hiển thị số Gold cao
nhất mua được trong một lần nạp niêm yết với ngân sách đó ở từng tiền tệ.
Nếu số tiền nhập khớp mức nạp niêm yết, Gold thưởng của mức đó được tính
vào số dư gốc. Giỏ đối chiếu mua các gói trong `price_v2.json` theo thứ tự
mệnh giá VND từ lớn đến nhỏ, mua lặp khi đủ Gold. Với mỗi tiền tệ, bảng cộng
giá khai báo của cùng giỏ rồi tìm tổ hợp mức nạp niêm yết có chi phí thấp
nhất để đạt lượng Gold cần thiết sau thưởng. Giá gói thiếu được báo ở dòng
tương ứng. Có thể bật ưu đãi tháng +110% nếu còn lượt mua. Trang chỉ tính
khi người dùng bấm nút.

`data/gold-prices.json` là catalog tĩnh cho trang `/gold`. Root phải có đúng
41 mã storefront chính thức; mỗi mã phải có đúng 10 card. Mỗi card chỉ có
bốn field `price`, `gold`, `bonus`, `monthly`: `price`, `gold` và `bonus` là
số dương hữu hạn, còn `monthly` là boolean. Mỗi currency phải có
đúng hai card monthly và tám card thường, không có row trùng. `bonus`
phải khớp giá trị hiển thị làm tròn đến hai chữ số thập phân: 110% `gold`
cho card monthly hoặc 5% `gold` cho card thường.
Server đọc snapshot hoàn chỉnh tối đa 1 MiB và validate toàn bộ catalog
trước khi gọi FX. Catalog thiếu, JSON sai, thiếu/thừa mã, sai số card
hoặc card không hợp lệ trả HTTP 503 đã được làm sạch:
`{"error":{"code":"GOLD_DATA_UNAVAILABLE","message":"Gold price data is unavailable."}}`.

`GET /api/gold-prices` trả `Cache-Control: no-store` với contract:

```json
{
  "schemaVersion": 1,
  "observedAt": "2026-12-02T11:54:00.000Z",
  "source": "official-static-json",
  "offers": {
    "USD": [{ "price": 10, "gold": 10, "bonus": 11, "monthly": true }]
  },
  "fx": {
    "USD": {
      "fxStatus": "fresh",
      "vndPerUnit": 26000,
      "fxLastUpdatedAt": "ISO-8601",
      "fxEvidence": {}
    }
  }
}
```

`offers` giữ nguyên 41 × 10 card từ catalog. `packages` chứa các mục
`{packageVnd, rate}` từ `price_v2.json`, gồm các giá khai báo trực tiếp.
`fx` chỉ hiển thị 41 mã
storefront nhưng dùng chung lần refresh/cache đầy đủ 43 ngoại tệ của estimate
hiện có. VND có `fxStatus: "not-required"`, `vndPerUnit: 1` và evidence
rỗng; ngoại tệ giữ nguyên trạng thái `fresh`, `stale` hoặc `unavailable`
cùng bằng chứng provider. FX lỗi chỉ làm currency tương ứng không thể
xếp hạng, không làm hỏng catalog hoặc API.

Khi cập nhật catalog, hãy ghi file tạm hoàn chỉnh cùng thư mục rồi
đổi tên nguyên tử sang `data/gold-prices.json`. Cùng thay đổi đó, cập
nhật `GOLD_OBSERVED_AT` trong `server.mjs` thành thời điểm UTC mà snapshot
mới được quan sát; không thay timestamp nếu chỉ format lại cùng dữ liệu.
Rollback phải gỡ đồng bộ
route API, allowlist `/gold`, bốn static asset, link điều hướng và catalog.

## Kiểm thử
```sh
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test
pnpm build
uv run --with playwright python test/migration-browser.py
```

Smoke test migration dùng Chrome, bản build thật, SQLite tạm và dữ liệu tỷ giá
fixture. `test/browser.py` là kiểm thử hồi quy giao diện legacy. Các test API
dùng HTTP cục bộ và nguồn tỷ giá giả lập.

## Phát triển với BMAD

Mở thư mục gốc workspace trong Codex hoặc Copilot, gọi `bmad` và chọn
game-topup. Xem [quy trình bàn giao](../../core/delivery.md),
[quy ước dự án](docs/knowledge/) và [hồ sơ tính năng cũ](docs/history/features/).

## Triển khai Vercel Hobby

Import repo vào project Vercel. Giữ lệnh cài đặt, build và thư mục output
mặc định trong `vercel.json`. Thiết lập các biến Production trong dashboard:

- `TURSO_DATABASE_URL` và `TURSO_AUTH_TOKEN` cho database Turso có quyền ghi.
- `GAME_TOPUP_ORIGIN` tùy chọn nếu dùng domain khác URL production của Vercel.
- `GAME_TOPUP_ADMIN_USER` và `GAME_TOPUP_ADMIN_PASSWORD` để bật quản trị.

Workflow **Capture prices** dùng GitHub Actions secret `ATLAS_CAPTURE_BASIC_TOKEN`.
Thiết lập cùng giá trị trong Vercel production là `GAME_TOPUP_CAPTURE_BASIC_TOKEN`.
Endpoint `POST /api/jobs/capture` chỉ chấp nhận HTTP Basic token này và không công khai
cho người dùng phía ngoài. Đặt repository variable `ATLAS_PRODUCTION_URL` nếu đổi
domain và chạy workflow thủ công để seed nếu cần. Workflow chạy một lần mỗi ngày lúc
03:00 giờ Việt Nam nhưng GitHub có thể trì hoãn theo tải.

Workflow mặc định dùng API cũ. Sau khi triển khai và kiểm tra API v2, đặt repository
variable `ATLAS_CAPTURE_API_VERSION` thành `v2`; xóa biến hoặc đặt `legacy` để rollback.

Backend tự tạo schema và nhập bảng giá ban đầu khi Turso còn trống.
Mặc định của chế độ local vẫn là SQLite dạng file.

## Giới hạn
Tỷ giá Frankfurter/Open ER là dữ liệu tham khảo theo chu kỳ, không phải tỷ giá
Visa hoặc realtime từng giây. Phí Visa mặc định 5% là giả định người dùng có
thể chỉnh sửa; ứng dụng không kết nối Visa và không thực hiện thanh toán hoặc
thu thập thông tin thẻ. Giá package explicit được lấy từ bảng giá hiện hành;
package chưa có dữ liệu được ước tính theo tỷ lệ từ benchmark 235.000 VND
và có thể khác giá thực tế.

Docs: https://frankfurter.dev/ ; https://www.exchangerate-api.com/docs/free
