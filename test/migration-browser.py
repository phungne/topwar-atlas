"""Browser smoke for the built frontend and actual migration backend.

Build frontend/dist before running:
    uv run --with playwright playwright install chromium
    MIGRATION_OLD_FRONTEND=/path/to/pre-migration-frontend \
        MIGRATION_OLD_GOLD=/path/to/pre-migration-gold.mjs \
        uv run --with playwright python test/migration-browser.py
"""

from contextlib import contextmanager
from pathlib import Path
from queue import Empty, Queue
from tempfile import TemporaryDirectory
from threading import Thread
import os
import re
import sqlite3
import subprocess

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
PRICE_API = "/api/topwar-payment-estimates"
V2_PRICE_API = "/api/v2/topwar-payment-estimates"
ADMIN_USER = "smoke-admin"
ADMIN_PASSWORD = "migration-smoke-only-credential"
SERVER_SCRIPT = """
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { buildServer } from './backend/index.ts';
import { FX_ENDPOINTS } from './test/fixtures/fx-endpoints.ts';

const priceSource = JSON.parse(await readFile('./data/price_v2.json', 'utf8'));
const currencies = Object.keys(priceSource.find(entry => entry.package === 235000).rate);
const distDirectory = process.env.SMOKE_DIST
  ? pathToFileURL(process.env.SMOKE_DIST)
  : undefined;
const fetcher = async () => ({
  ok: true,
  json: async () => [{ base: 'EUR', quote: 'VND', rate: 27000 },
    ...currencies.filter(currency => currency !== 'VND' && currency !== 'EUR')
      .map(currency => ({ base: 'EUR', quote: currency, rate: 1 }))],
});
const app = await buildServer({
  fxEndpoints: FX_ENDPOINTS,
  dbPath: process.env.SMOKE_DATABASE,
  clock: () => Date.parse('2026-12-04T20:00:00Z'),
  adminUser: process.env.SMOKE_USER,
  adminPassword: process.env.SMOKE_PASSWORD,
  ...(distDirectory ? { distDirectory } : {}),
  fetcher,
});
await app.capture();
await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
process.on('SIGTERM', () => {
  void app.close().then(() => process.exit(0));
});
console.log('SMOKE_URL http://127.0.0.1:' + app.server.address().port);
"""


@contextmanager
def migration_server(dist_directory=None):
    temporary_directory = TemporaryDirectory(prefix="topwar-migration-browser-")
    database = Path(temporary_directory.name) / "migration-browser.sqlite"
    def remove_database():
        for path in (
            database,
            database.with_name(database.name + "-shm"),
            database.with_name(database.name + "-wal"),
        ):
            path.unlink(missing_ok=True)

    remove_database()
    try:
        process = subprocess.Popen(
            ["node", "--import", "tsx", "--input-type=module", "-e", SERVER_SCRIPT],
            cwd=ROOT,
            env={
                **os.environ,
                "SMOKE_DATABASE": str(database),
                "SMOKE_USER": ADMIN_USER,
                "SMOKE_PASSWORD": ADMIN_PASSWORD,
                **(
                    {"SMOKE_DIST": str(Path(dist_directory).resolve()) + "/"}
                    if dist_directory
                    else {}
                ),
            },
            stdout=subprocess.PIPE,
            text=True,
        )
        ready = Queue()

        def read_output():
            for line in process.stdout:
                if line.startswith("SMOKE_URL "):
                    ready.put(line.removeprefix("SMOKE_URL ").strip())
            ready.put(None)

        Thread(target=read_output, daemon=True).start()
        try:
            try:
                url = ready.get(timeout=20)
            except Empty:
                raise RuntimeError("Migration backend did not print its ready URL") from None
            if not url:
                raise RuntimeError(f"Migration backend exited before ready: {process.poll()}")
            yield url, database
        finally:
            if process.poll() is None:
                process.terminate()
            process.wait(timeout=10)
            process.stdout.close()
            remove_database()
    except Exception:
        remove_database()
        raise
    finally:
        temporary_directory.cleanup()


def api_envelope(data):
    return {
        "data": data,
        "errorCode": None,
        "errorMessage": None,
        "error3rdParty": None,
        "error3rdMsg": None,
    }


def history_response_matches(response, api_v2, selected_range, currency):
    request = response.request
    if api_v2:
        body = request.post_data_json
        return (
            request.method == "POST"
            and response.url.endswith("/api/v2/history")
            and isinstance(body, dict)
            and body.get("data")
            == {"range": selected_range, "currency": currency}
        )
    return (
        request.method == "GET"
        and f"/api/history?range={selected_range}&currency={currency}" in response.url
    )


def response_data(response, api_v2):
    body = response.json()
    return body["data"] if api_v2 else body


def check_history_chart_rendering(browser, url, api_v2):
    page = browser.new_page(viewport={"width": 1000, "height": 900}, device_scale_factor=1)
    history_endpoint = "**/api/v2/history" if api_v2 else "**/api/history?*"

    def history_snapshot(day, available):
        time = f"2026-12-0{day}T20:00:00.000Z"
        return {
            "capturedAt": time,
            "data": {
                "schemaVersion": 2,
                "generatedAt": time,
                "packages": [{
                    "packageId": "benchmark",
                    "packageVnd": 235000,
                    "options": [{
                        "currency": "USD",
                        "nativeAmount": 10,
                        "fxStatus": "fresh" if available else "unavailable",
                        "vndPerUnit": 1000 if available else None,
                        "fxLastUpdatedAt": None,
                        "fxEvidence": None,
                    }],
                }],
            },
        }

    def check_chart(snapshots, interval, expected_min_width):
        body = {"snapshots": snapshots}
        if interval:
            body["intervalMs"] = 86_400_000
        page.route(
            history_endpoint,
            lambda route: route.fulfill(
                json=api_envelope(body) if api_v2 else body
            ),
        )
        page.goto(f"{url}/?view=history&range=1w&currency=USD")
        chart = page.locator('figure [role="img"]')
        expect(chart).to_be_visible()
        # Inspect actual chart canvas pixels, not chart configuration or the data table.
        pixel_columns = """chart => {
          const columns = new Set(), rows = new Set();
          for (const canvas of chart.querySelectorAll('canvas')) {
            const context = canvas.getContext('2d');
            const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
            for (let y = 0; y < canvas.height; y++) {
              for (let x = 0; x < canvas.width; x++) {
                const i = (y * canvas.width + x) * 4;
                if (data[i] === 5 && data[i + 1] === 121 && data[i + 2] === 121
                    && data[i + 3] > 200) {
                  columns.add(x);
                  rows.add(y);
                }
              }
            }
          }
          return { columns: [...columns].sort((a, b) => a - b), rows: [...rows].sort((a, b) => a - b) };
        }"""
        page.wait_for_function(f"""() => {{
          const chart = document.querySelector('figure [role="img"]');
          return chart && ({pixel_columns})(chart).columns.length > 0;
        }}""")
        pixels = chart.evaluate(pixel_columns)
        columns = pixels["columns"]
        groups = []
        for column in columns:
            if not groups or column > groups[-1][-1] + 3:
                groups.append([])
            groups[-1].append(column)
        assert len(groups) == 2, (
            f"Expected two separated teal chart segments, got "
            f"{[(group[0], group[-1]) for group in groups]}, rows {pixels['rows']}"
        )
        assert all(len(group) >= expected_min_width for group in groups), groups
        assert groups[1][0] - groups[0][-1] > 20, groups
        if interval:
            page.set_viewport_size({"width": 320, "height": 900})
            page.wait_for_function("""() => {
              const canvas = document.querySelector('figure [role="img"] canvas');
              return canvas && canvas.getBoundingClientRect().width < 300;
            }""")
            page.set_viewport_size({"width": 1440, "height": 900})
            page.wait_for_function("""() => {
              const chart = document.querySelector('figure [role="img"]');
              const canvas = chart?.querySelector('canvas');
              return canvas && canvas.getBoundingClientRect().width > 800;
            }""")
            page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
            resized = chart.evaluate(pixel_columns)["columns"]
            canvas_width = chart.locator("canvas").first.evaluate("(canvas) => canvas.width")
            assert resized and resized[-1] - resized[0] > canvas_width * 0.5, (
                "Chart data did not fill the plot after resizing",
                (resized[0], resized[-1]) if resized else None,
                canvas_width,
            )
        page.unroute(history_endpoint)

    try:
        check_chart([history_snapshot(1, True), history_snapshot(2, True)], False, 4)
        check_chart(
            [history_snapshot(day, day != 3) for day in range(1, 6)],
            True,
            20,
        )
    finally:
        page.close()


def smoke(url, api_v2):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        page = browser.new_page(viewport={"width": 390, "height": 844})
        page.set_default_timeout(7000)
        page_errors = []
        price_requests = []
        price_api = V2_PRICE_API if api_v2 else PRICE_API
        if not api_v2:
            page.route(
                "**/gold.mjs",
                lambda route: route.fulfill(
                    path=os.environ["MIGRATION_OLD_GOLD"],
                    content_type="text/javascript; charset=utf-8",
                ),
            )
            page.route(
                "**/locales/*/translation.json",
                lambda route: route.fulfill(
                    path=str(
                        ROOT
                        / "frontend"
                        / "dist"
                        / "locales"
                        / route.request.url.split("/locales/", 1)[1]
                    )
                ),
            )
        page.on("pageerror", lambda error: page_errors.append(str(error)))
        page.on("request", lambda request: price_requests.append(request.url)
                if price_api in request.url else None)
        page.clock.install()
        with page.expect_response(lambda response: price_api in response.url) as initial_prices:
            page.goto(url, referer="https://referrer.example/?private=value")
        assert initial_prices.value.ok
        results = page.locator(".dashboard-grid-table").first
        expect(results.locator("tbody tr")).to_have_count(8)
        expect(results.get_by_role("columnheader", name="Nguồn", exact=True)).to_have_count(0)
        expect(page.get_by_role("heading", name="Tìm phương án nạp phù hợp")).to_be_visible()
        history_link = page.get_by_role("link", name="Lịch sử giá")
        emoji_link = page.get_by_role("link", name="Thư viện emoji")
        if page.get_by_role("button", name="Thu gọn menu").count():
            page.get_by_role("button", name="Thu gọn menu").click()
            expect(history_link).to_be_hidden()
        page.get_by_role("button", name="Mở rộng menu").click()
        expect(page.get_by_role("link", name="Lịch sử giá")).to_be_visible()
        expect(emoji_link).to_be_visible()
        expect(emoji_link).to_have_attribute("href", "/836")
        page.set_viewport_size({"width": 1440, "height": 900})
        sidebar = page.locator(".dashboard-sidebar")
        expanded_width = sidebar.bounding_box()["width"]
        page.get_by_role("button", name="Thu gọn menu").focus()
        page.get_by_role("button", name="Thu gọn menu").press("Enter")
        expect(page.get_by_role("button", name="Mở rộng menu")).to_have_attribute("aria-expanded", "false")
        expect(page.get_by_role("link", name="Lịch sử giá")).to_be_visible()
        expect(emoji_link).to_be_visible()
        expect(emoji_link).to_have_attribute("title", "Thư viện emoji")
        assert sidebar.bounding_box()["width"] < expanded_width
        page.get_by_role("button", name="Mở rộng menu").click()
        page.set_viewport_size({"width": 390, "height": 844})
        filters = page.get_by_role("group", name="Xếp hạng chi phí")
        expect(filters.get_by_role("spinbutton", name="Phí Visa (%)")).to_be_visible()
        expect(filters.get_by_role("spinbutton", name="Giá mỗi phiếu Funtap (VND)")).to_be_visible()
        expect(page.locator(".hero")).to_contain_text("Ước tính gồm phí Visa")
        package = page.get_by_role("combobox", name="Giá Funtap", exact=True)
        expect(package.locator('option[value="26000"]')).to_contain_text("192")
        expect(package.locator('option[value="26000"]')).to_contain_text("22.272")
        package.select_option("52000")
        expect(package).to_have_value("52000")
        package.select_option("235000")
        ticket_price = page.get_by_role("spinbutton", name="Giá mỗi phiếu Funtap (VND)")
        ticket_price.fill("100")
        expect(package.locator('option[value="26000"]')).to_contain_text("19.200")
        ticket_price.fill("116")
        page.clock.fast_forward(60 * 60 * 1000)
        assert len(price_requests) == 1, "Filters or polling fetched price data again"

        with page.expect_response(lambda response: price_api in response.url) as response:
            page.get_by_role("button", name="Xem Giá", exact=True).click()
        assert response.value.ok, (response.value.status, response.value.request.method, response.value.text())
        expect(page.get_by_role("heading", name="Xếp hạng chi phí")).to_be_visible()
        assert len(price_requests) == 2
        expect(results.locator("tbody tr")).to_have_count(8)
        page.get_by_role("button", name="Trang sau").click()
        expect(page.get_by_role("button", name="2", exact=True)).to_have_attribute("aria-current", "page")
        expect(results.get_by_role("columnheader", name="Quốc gia / khu vực")).to_be_visible()
        expect(results.get_by_role("columnheader", name="Cập nhật FX")).to_have_count(0)
        page.get_by_role("button", name="1", exact=True).click()
        highlighted = results.locator(".dashboard-funtap-row")
        next_page = page.get_by_role("button", name="Trang sau")
        while not highlighted.count() and next_page.is_enabled():
            next_page.click()
        expect(highlighted).to_contain_text("Funtap")
        expect(highlighted).to_contain_text("Việt Nam")
        page.get_by_role("combobox", name="Sắp xếp theo tổng ước tính").select_option("descending")
        for width in (360, 899, 900, 1440):
            page.set_viewport_size({"width": width, "height": 900})
            assert page.evaluate("document.documentElement.scrollWidth === innerWidth"), width
            header = results.locator("thead th").first.bounding_box()
            cell = results.locator("tbody tr").first.locator("th").bounding_box()
            assert abs(header["x"] - cell["x"]) < 1, width
        page.set_viewport_size({"width": 390, "height": 844})
        page.route(f"**{price_api}", lambda route: route.abort())
        page.get_by_role("button", name="Xem Giá", exact=True).click()
        expect(page.get_by_text("Cập nhật thất bại.", exact=False)).to_be_visible()
        expect(page.get_by_role("heading", name="Xếp hạng chi phí")).to_be_visible()
        page.unroute(f"**{price_api}")
        assert len(price_requests) == 3

        language = page.get_by_role("combobox", name="Ngôn ngữ")
        language.select_option("en-US")
        expect(page.get_by_role("heading", name="Cost ranking")).to_be_visible()
        assert len(price_requests) == 3, "Changing locale fetched price data again"
        with page.expect_response(lambda response: price_api in response.url) as reopened_prices:
            page.reload()
        assert reopened_prices.value.ok
        expect(page.get_by_role("heading", name="Find the best top-up option")).to_be_visible()
        page.clock.fast_forward(60 * 60 * 1000)
        assert len(price_requests) == 4, "Reload did not fetch once or polling fetched again"

        for legacy_range in ("today", "3d", "1w", "1m"):
            with page.expect_response(
                lambda response: history_response_matches(
                    response, api_v2, "1w", "EUR"
                )
            ) as history:
                page.goto(
                    f"{url}/?view=history&range={legacy_range}&currency=EUR"
                )
            assert history.value.ok
            assert len(response_data(history.value, api_v2)["snapshots"]) >= 1
            expect(page.get_by_role("heading", name="Compare prices over time")).to_be_visible()
            expect(page.get_by_role("button", name="Today", exact=True)).to_have_count(0)
            expect(page.get_by_role("button", name="3 days", exact=True)).to_have_count(0)
            expect(page.get_by_role("button", name="1 week", exact=True)).to_have_count(0)
            expect(page.get_by_role("button", name="1 month", exact=True)).to_have_count(0)
            prices = page.get_by_role("combobox", name="Native price")
            packages = page.get_by_role("combobox", name="Package value")
            expect(prices).to_have_count(0)
            expect(packages).to_be_visible()
            assert packages.locator("option").count() > 0
            assert packages.locator("option:checked").count() == 1
            expect(page.get_by_role("img", name=re.compile("Seven Bangkok calendar days"))).to_be_visible()
            expect(page.get_by_role("link", name="TradingView", exact=True)).to_be_visible()
            data_summary = page.get_by_text("View chart data", exact=True)
            data_summary.focus()
            data_summary.press("Enter")
            expect(
                page.get_by_role("table", name="Compare prices over time.")
            ).to_be_visible()
        packages = page.get_by_role("combobox", name="Package value")
        assert packages.locator("option").count() > 1
        packages.focus()
        packages.select_option(index=1)
        assert packages.locator("option:checked").count() == 1
        assert packages.input_value() == packages.locator("option").nth(1).get_attribute("value")
        def check_history_layout(currency_name, package_name):
            currency = page.get_by_role("combobox", name=currency_name)
            packages = page.get_by_role("combobox", name=package_name)
            for width in (320, 360, 390, 768, 1440):
                page.set_viewport_size({"width": width, "height": 844})
                page.wait_for_function("document.documentElement.scrollWidth === innerWidth")
                currency_box = currency.bounding_box()
                package_box = packages.bounding_box()
                horizontal_gap = package_box["x"] - (currency_box["x"] + currency_box["width"])
                vertical_gap = package_box["y"] - (currency_box["y"] + currency_box["height"])
                assert max(horizontal_gap, vertical_gap) >= 12, (width, horizontal_gap, vertical_gap)
                for control in (currency, packages):
                    assert control.evaluate("""(select) => {
                        const label = select.closest('.MuiFormControl-root').querySelector('label');
                        return label.scrollWidth <= label.clientWidth + 1;
                    }"""), f"{control.get_attribute('name')} label is clipped at {width}px"
                if width == 320:
                    table = page.locator("figure div.overflow-auto")
                    assert table.evaluate("(element) => element.scrollWidth > element.clientWidth")

        check_history_layout("Payment currency", "Package value")
        if page.get_by_role("button", name="Expand menu").count():
            page.get_by_role("button", name="Expand menu").click()
        language = page.locator(".dashboard-language select")
        language.select_option("vi-VN")
        expect(page.get_by_role("combobox", name="Mệnh giá")).to_have_count(0)
        expect(page.get_by_role("combobox", name="Gói nạp")).to_be_visible()
        expect(page.get_by_text("Xem dữ liệu biểu đồ", exact=True)).to_be_visible()
        check_history_layout("Tiền tệ thanh toán", "Gói nạp")
        language.select_option("en-US")
        expect(page.get_by_role("combobox", name="Native price")).to_have_count(0)
        currency = page.get_by_role("combobox", name="Payment currency")
        with page.expect_response(
            lambda response: history_response_matches(
                response, api_v2, "1w", "USD"
            )
        ) as currency_history:
            currency.select_option("USD")
        assert currency_history.value.ok
        expect(currency).to_have_value("USD")
        packages = page.get_by_role("combobox", name="Package value")
        expect(packages).to_be_visible()
        assert packages.locator("option:checked").count() == 1
        expect(page.get_by_role("img", name=re.compile("Seven Bangkok calendar days"))).to_be_visible()
        assert len(price_requests) == 4, "History requested the comparison endpoint"

        direct = page.request.put(f"{url}/api/admin/prices", data=[], headers={"Origin": url})
        assert direct.status == 401
        page.get_by_role("link", name="Price catalog", exact=True).click()
        expect(page.get_by_role("button", name="Save version")).to_have_count(0)
        page.get_by_label("Username").fill(ADMIN_USER)
        page.get_by_label("Password").fill(ADMIN_PASSWORD)
        page.get_by_role("button", name="Sign in", exact=True).click()
        expect(page.get_by_role("button", name="Save version")).to_be_visible()
        price = page.get_by_role("spinbutton", name="Native price USD", exact=True)
        price.fill(str(float(price.input_value()) + 0.25))
        expected_update_method = "POST" if api_v2 else "PUT"
        expected_update_path = (
            "/api/v2/admin/prices/update" if api_v2 else "/api/admin/prices"
        )
        with page.expect_response(
            lambda response: response.request.method == expected_update_method
            and response.url.endswith(expected_update_path)
        ) as saved:
            page.get_by_role("button", name="Save version").click()
        assert saved.value.ok
        expect(page.get_by_text("Price catalog version saved.", exact=True)).to_be_visible()
        page.get_by_role("button", name="Sign out", exact=True).click()
        expect(page.get_by_role("button", name="Sign in", exact=True)).to_be_visible()
        expect(page.get_by_role("button", name="Save version")).to_have_count(0)
        with page.expect_response(lambda response: response.url.endswith("/gold.css")) as stylesheet:
            page.locator('nav a[href^="/gold"]').click()
        assert stylesheet.value.ok
        assert "text/css" in stylesheet.value.headers["content-type"]
        expect(page).to_have_url(re.compile(r"/gold\?.*currency=USD"))
        expect(page.locator('nav a[href^="/gold"]')).to_have_attribute("aria-current", "page")
        expect(page.get_by_role("link", name="Price history", exact=True)).to_have_attribute(
            "href", re.compile(r"currency=USD")
        )
        gold = page.frame_locator("main iframe")
        assert gold.locator("body").evaluate("(body) => getComputedStyle(body).backgroundColor") == "rgb(247, 248, 252)"
        expect(gold.get_by_role("button", name="Tính toán")).to_be_visible()
        expect(gold.locator("#results")).to_be_hidden()
        gold_method = "POST" if api_v2 else "GET"
        gold_path = "/api/v2/gold-prices" if api_v2 else "/api/gold-prices"
        with page.expect_response(
            lambda response: response.request.method == gold_method
            and response.url.endswith(gold_path)
        ) as gold_prices:
            gold.get_by_role("button", name="Tính toán").click()
        assert gold_prices.value.ok
        if api_v2:
            gold_request = gold_prices.value.request.post_data_json
            assert gold_request["data"] == {}
            assert all(
                gold_request[field] is None
                for field in ("errorCode", "errorMessage", "error3rdParty", "error3rdMsg")
            )
        else:
            gold_payload = gold_prices.value.json()
            assert gold_payload["schemaVersion"] == 1
            assert {"offers", "fx", "packages"} <= set(gold_payload)
        expect(gold.locator("#results")).to_be_visible()
        for width in (390, 1440):
            page.set_viewport_size({"width": width, "height": 844})
            page.wait_for_function("""() => {
              const frame = document.querySelector('main iframe');
              const root = frame?.contentDocument?.documentElement;
              return root && getComputedStyle(root).overflowY === 'hidden'
                && root.scrollHeight <= frame.clientHeight + 1;
            }""")
            gold.locator("footer").scroll_into_view_if_needed()
            assert page.evaluate("window.scrollY") > 0
            assert gold.locator("html").evaluate("(root) => root.scrollTop") == 0
        page.go_back()
        expect(page.get_by_role("button", name="Sign in", exact=True)).to_be_visible()
        page.goto(f"{url}/gold")
        expect(page.locator('nav a[href^="/gold"]')).to_have_attribute("aria-current", "page")
        expect(gold.get_by_role("button", name="Tính toán")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
        page.get_by_role("link", name="Emoji gallery").click()
        expect(page).to_have_url(f"{url}/836")
        expect(page.get_by_role("heading", name="Emoji gallery")).to_be_visible()
        expect(page.locator(".dashboard-shell")).to_be_visible()
        expect(page.locator('nav a[href="/836"]')).to_have_attribute("aria-current", "page")
        assert not page_errors, f"Browser raised errors: {page_errors}"
        check_history_chart_rendering(browser, url, api_v2)
        browser.close()


def check_access_log(database):
    with sqlite3.connect(f"{database.as_uri()}?mode=ro", uri=True) as connection:
        login = connection.execute(
            "SELECT account, session_id FROM access_events WHERE event = 'login_succeeded'"
        ).fetchone()
        edit = connection.execute(
            """SELECT account, session_id, previous_revision, revision
               FROM access_events WHERE event = 'prices_updated'"""
        ).fetchone()
        public_visit = connection.execute(
            """SELECT source, network FROM access_events
               WHERE event = 'visit' AND source = 'referrer.example'"""
        ).fetchone()
    assert login and login[0] == ADMIN_USER
    assert edit and edit[:2] == login and edit[3] > edit[2]
    assert public_visit == ("referrer.example", "127.0.0.0/24")


if __name__ == "__main__":
    if not (ROOT / "frontend/dist/index.html").is_file():
        raise SystemExit("Build frontend/dist before running the migration browser smoke.")
    old_frontend = os.environ.get("MIGRATION_OLD_FRONTEND")
    if not old_frontend:
        raise SystemExit(
            "Set MIGRATION_OLD_FRONTEND to the preserved pre-migration frontend "
            "to exercise both browser generations."
        )
    if not (Path(old_frontend) / "index.html").is_file():
        raise SystemExit("MIGRATION_OLD_FRONTEND must contain index.html.")
    old_gold = os.environ.get("MIGRATION_OLD_GOLD")
    if not old_gold or not Path(old_gold).is_file():
        raise SystemExit("Set MIGRATION_OLD_GOLD to the pre-migration gold.mjs.")
    with migration_server() as (base_url, database):
        smoke(base_url, api_v2=True)
        check_access_log(database)
    with migration_server(old_frontend) as (base_url, database):
        smoke(base_url, api_v2=False)
        check_access_log(database)
    print("Migration browser smoke passed")
