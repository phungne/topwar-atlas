"""Browser smoke for the built frontend and actual migration backend.

Build frontend/dist before running:
    uv run --with playwright python test/migration-browser.py
"""

from contextlib import contextmanager
from pathlib import Path
from queue import Empty, Queue
from threading import Thread
import os
import re
import sqlite3
import subprocess

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
PRICE_API = "/api/topwar-payment-estimates"
ADMIN_USER = "smoke-admin"
ADMIN_PASSWORD = "migration-smoke-only-credential"
SERVER_SCRIPT = """
import { readFile } from 'node:fs/promises';
import { buildServer } from './backend/index.ts';
import { FX_ENDPOINTS } from './test/fixtures/fx-endpoints.ts';

const priceSource = JSON.parse(await readFile('./data/price_v2.json', 'utf8'));
const currencies = Object.keys(priceSource.find(entry => entry.package === 235000).rate);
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
  fetcher,
});
await app.capture();
await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
console.log('SMOKE_URL http://127.0.0.1:' + app.server.address().port);
"""


@contextmanager
def migration_server():
    database = ROOT / "test" / ".migration-browser.sqlite"
    database.unlink(missing_ok=True)
    try:
        process = subprocess.Popen(
            ["node", "--import", "tsx", "--input-type=module", "-e", SERVER_SCRIPT],
            cwd=ROOT,
            env={**os.environ, "SMOKE_DATABASE": str(database),
                 "SMOKE_USER": ADMIN_USER, "SMOKE_PASSWORD": ADMIN_PASSWORD},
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
            database.unlink(missing_ok=True)
    except Exception:
        database.unlink(missing_ok=True)
        raise


def smoke(url):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome")
        page = browser.new_page(viewport={"width": 390, "height": 844})
        page.set_default_timeout(7000)
        page_errors = []
        price_requests = []
        page.on("pageerror", lambda error: page_errors.append(str(error)))
        page.on("request", lambda request: price_requests.append(request.url)
                if PRICE_API in request.url else None)
        page.clock.install()
        with page.expect_response(lambda response: PRICE_API in response.url) as initial_prices:
            page.goto(url, referer="https://referrer.example/?private=value")
        assert initial_prices.value.ok
        results = page.locator(".dashboard-grid-table").first
        expect(results.locator("tbody tr")).to_have_count(8)
        expect(results.get_by_role("columnheader", name="Nguồn", exact=True)).to_have_count(0)
        expect(page.get_by_role("heading", name="Tìm phương án nạp phù hợp")).to_be_visible()
        toggle = page.get_by_role("button", name="Thu gọn menu")
        toggle.click()
        expect(page.get_by_role("link", name="Lịch sử giá")).to_be_hidden()
        page.get_by_role("button", name="Mở rộng menu").click()
        expect(page.get_by_role("link", name="Lịch sử giá")).to_be_visible()
        page.set_viewport_size({"width": 1440, "height": 900})
        sidebar = page.locator(".dashboard-sidebar")
        expanded_width = sidebar.bounding_box()["width"]
        toggle.focus()
        toggle.press("Enter")
        expect(page.get_by_role("button", name="Mở rộng menu")).to_have_attribute("aria-expanded", "false")
        expect(page.get_by_role("link", name="Lịch sử giá")).to_be_visible()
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

        with page.expect_response(lambda response: PRICE_API in response.url) as response:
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
        page.route(f"**{PRICE_API}", lambda route: route.abort())
        page.get_by_role("button", name="Xem Giá", exact=True).click()
        expect(page.get_by_text("Cập nhật thất bại.", exact=False)).to_be_visible()
        expect(page.get_by_role("heading", name="Xếp hạng chi phí")).to_be_visible()
        page.unroute(f"**{PRICE_API}")
        assert len(price_requests) == 3

        language = page.get_by_role("combobox", name="Ngôn ngữ")
        language.select_option("en-US")
        expect(page.get_by_role("heading", name="Cost ranking")).to_be_visible()
        assert len(price_requests) == 3, "Changing locale fetched price data again"
        with page.expect_response(lambda response: PRICE_API in response.url) as reopened_prices:
            page.reload()
        assert reopened_prices.value.ok
        expect(page.get_by_role("heading", name="Find the best top-up option")).to_be_visible()
        page.clock.fast_forward(60 * 60 * 1000)
        assert len(price_requests) == 4, "Reload did not fetch once or polling fetched again"

        page.get_by_role("link", name="Price history", exact=True).click()
        expect(page.get_by_role("heading", name="Compare prices over time")).to_be_visible()
        currency = page.get_by_role("combobox", name="Payment currency")
        currency.select_option("EUR")
        expect(currency).to_have_value("EUR")
        for label, query in (("3 days", "3d"), ("1 week", "1w"), ("1 month", "1m"), ("Today", "today")):
            with page.expect_response(lambda response: response.request.method == "GET"
                                      and f"/api/history?range={query}" in response.url) as history:
                page.get_by_role("button", name=label, exact=True).click()
            assert history.value.ok
            assert len(history.value.json()["snapshots"]) >= 1
            expect(page.get_by_role("button", name=label, exact=True)).to_have_attribute("aria-pressed", "true")
            expect(page.locator("main svg").last).to_be_visible()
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
        with page.expect_response(lambda response: response.request.method == "PUT"
                                  and response.url.endswith("/api/admin/prices")) as saved:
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
        expect(page).to_have_url(re.compile(r"/gold\?.*currency=EUR"))
        expect(page.locator('nav a[href^="/gold"]')).to_have_attribute("aria-current", "page")
        expect(page.get_by_role("link", name="Price history", exact=True)).to_have_attribute(
            "href", re.compile(r"currency=EUR")
        )
        gold = page.frame_locator("main iframe")
        assert gold.locator("body").evaluate("(body) => getComputedStyle(body).backgroundColor") == "rgb(247, 248, 252)"
        expect(gold.get_by_role("button", name="Tính toán")).to_be_visible()
        expect(gold.locator("#results")).to_be_hidden()
        gold.get_by_role("button", name="Tính toán").click()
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
        assert not page_errors, f"Browser raised errors: {page_errors}"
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
    with migration_server() as (base_url, database):
        smoke(base_url)
        check_access_log(database)
    print("Migration browser smoke passed")
