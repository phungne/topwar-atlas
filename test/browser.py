from pathlib import Path
import copy
import json
import math
import os
import subprocess
import time

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
PRICE_SOURCE = json.loads((ROOT / "data/price_v2.json").read_text())
BENCHMARK = next(source["rate"] for source in PRICE_SOURCE if source["package"] == 235000)
CURRENCIES = list(BENCHMARK)
ENDPOINT = "/api/topwar-payment-estimates"


def provider(name, status, rate=None):
    return {
        "provider": name,
        "status": status,
        "attemptedAt": "2026-12-02T04:00:00.000Z",
        "completedAt": "2026-12-02T04:00:01.000Z",
        "vndPerUnit": rate,
    }


def make_package(source):
    options = []
    for currency, benchmark_amount in BENCHMARK.items():
        amount = source["rate"].get(currency, benchmark_amount * (source["package"] / 235000))
        if currency == "VND":
            options.append({
                "currency": currency,
                "nativeAmount": amount,
                "fxStatus": "not-required",
                "vndPerUnit": 1,
                "fxLastUpdatedAt": None,
                "fxEvidence": None,
            })
            continue
        if currency == "CHF":
            rate, status = 40000, "stale"
        elif currency == "QAR":
            rate, status = None, "unavailable"
        else:
            rate, status = 25000, "fresh"
        fx_evidence = None if status == "unavailable" else {
            "selectedProvider": "Frankfurter",
            "providers": [provider("Frankfurter", "usable", rate), provider("Open ER", "not-requested")],
            "lastUsable": None,
        }
        options.append({
            "currency": currency,
            "nativeAmount": amount,
            "fxStatus": status,
            "vndPerUnit": rate,
            "fxLastUpdatedAt": None if status == "unavailable" else "2026-12-02T04:00:00.000Z",
            "fxEvidence": fx_evidence,
        })
    value = source["package"]
    return {
        "packageId": f"package-{value}-vnd",
        "packageVnd": value,
        "options": options,
    }


def make_fixture():
    return {
        "schemaVersion": 2,
        "generatedAt": "2026-12-02T04:01:00.000Z",
        "packages": [make_package(source) for source in PRICE_SOURCE],
    }


def currency_row(page, currency):
    return page.locator("tr.comparison-row:not(.funtap-row)").filter(
        has=page.locator("th.currency-code", has_text=currency)
    )


def native_amount(page, currency):
    text = currency_row(page, currency).locator(".native-price").inner_text()
    return float(text.replace(".", "").replace(",", "."))


server = subprocess.Popen(
    [
        "node", "--import", "tsx", "--input-type=module", "-e",
        "import { createServer } from './server.ts'; createServer().listen(3101, '127.0.0.1');",
    ],
    cwd=ROOT,
)
try:
    time.sleep(0.5)
    with sync_playwright() as playwright:
        chromium = os.environ.get("CHROMIUM_PATH")
        browser = playwright.chromium.launch(
            **({"executable_path": chromium} if chromium else {"channel": "chrome"}),
        )
        page = browser.new_page(viewport={"width": 1440, "height": 1100})
        errors = []
        requests = []
        mode = {"value": "success"}
        fixture = make_fixture()
        page.on("pageerror", lambda error: errors.append(str(error)))

        def api(route):
            request = route.request
            requests.append({"method": request.method, "url": request.url, "post_data": request.post_data})
            response = copy.deepcopy(fixture)
            if mode["value"] == "success":
                route.fulfill(status=200, json=response)
            elif mode["value"] == "all-unavailable":
                for package in response["packages"]:
                    for option in package["options"]:
                        if option["currency"] != "VND":
                            option.update({
                                "fxStatus": "unavailable", "vndPerUnit": None,
                                "fxLastUpdatedAt": None, "fxEvidence": None,
                            })
                route.fulfill(status=200, json=response)
            elif mode["value"] == "incomplete":
                response["packages"][0]["options"].pop()
                route.fulfill(status=200, json=response)
            elif mode["value"] == "duplicate-id":
                response["packages"][1]["packageId"] = response["packages"][0]["packageId"]
                route.fulfill(status=200, json=response)
            elif mode["value"] == "duplicate-value":
                response["packages"][1]["packageVnd"] = response["packages"][0]["packageVnd"]
                response["packages"][1]["options"] = copy.deepcopy(response["packages"][0]["options"])
                route.fulfill(status=200, json=response)
            elif mode["value"] == "missing-benchmark":
                response["packages"] = [package for package in response["packages"] if package["packageVnd"] != 235000]
                route.fulfill(status=200, json=response)
            elif mode["value"] == "client-error":
                route.fulfill(status=403, json={"error": {"code": "FORBIDDEN", "message": "Forbidden"}})
            elif mode["value"] == "server-error":
                route.fulfill(status=503, json={
                    "error": {"code": "PRICE_DATA_UNAVAILABLE", "message": "Package price data is unavailable."}
                })
            elif mode["value"] == "network":
                route.abort("failed")

        page.route(f"**{ENDPOINT}", api)
        page.goto("http://127.0.0.1:3101")

        expect(page.locator("#loading")).to_be_hidden()
        expect(page.locator("#benchmarks > section")).to_have_count(1)
        expect(page.locator("tr.comparison-row:not(.funtap-row)")).to_have_count(44)
        expect(page.locator("#package-help")).to_contain_text("Giá còn thiếu được ước tính")
        expect(page.locator("#package-help")).to_contain_text("235.000")
        assert math.isclose(native_amount(page, "USD"), 8.99)
        expect(currency_row(page, "QAR")).to_contain_text("Không có ước tính")
        expect(page.locator("#status")).to_contain_text("tỷ giá cũ")
        assert all(item["method"] == "GET" and item["post_data"] is None for item in requests)

        # Exact package values win over proportional estimates.
        page.locator("#package-vnd").select_option("529000")
        expect(page.locator("#benchmarks > section")).to_have_count(1)
        assert math.isclose(native_amount(page, "USD"), 19.99)

        # Partial packages use their explicit values and scale only missing currencies.
        page.locator("#package-vnd").select_option("1299000")
        assert math.isclose(native_amount(page, "USD"), 49.99)
        assert math.isclose(native_amount(page, "HRK"), BENCHMARK["HRK"] * 1299000 / 235000, abs_tol=1e-8)
        expect(page.locator("#benchmarks > section")).to_have_count(1)
        page.locator("#package-vnd").select_option("529000")
        assert math.isclose(native_amount(page, "USD"), 19.99)
        page.locator("#package-vnd").select_option("26000")
        assert math.isclose(native_amount(page, "USD"), 0.99)
        page.locator("#package-vnd").select_option("529000")
        assert math.isclose(native_amount(page, "USD"), 19.99)

        # Invalid Visa input clears results without a request; valid input restores the selected package.
        initial_request_count = len(requests)
        page.locator("#visa-percent").fill("")
        expect(page.locator("#visa-error")).to_be_visible()
        expect(page.locator("#benchmarks > section")).to_have_count(0)
        page.locator("#visa-percent").fill("5")
        expect(page.locator("#visa-error")).to_be_hidden()
        assert math.isclose(native_amount(page, "USD"), 19.99)
        assert len(requests) == initial_request_count

        # A failed refresh retains the last successful exact-package result.
        mode["value"] = "network"
        page.locator("#refresh").click()
        expect(page.locator("#status")).to_contain_text("Không thể kết nối")
        expect(page.locator("#error")).to_be_hidden()
        assert math.isclose(native_amount(page, "USD"), 19.99)

        # Validation and HTTP errors fail closed on an initial load.
        error_page = browser.new_page()
        error_page.route(f"**{ENDPOINT}", api)
        for invalid_mode in ("incomplete", "duplicate-id", "duplicate-value", "missing-benchmark"):
            mode["value"] = invalid_mode
            error_page.goto("http://127.0.0.1:3101")
            expect(error_page.locator("#error-message")).to_contain_text("không đúng định dạng")
        mode["value"] = "client-error"
        error_page.goto("http://127.0.0.1:3101")
        expect(error_page.locator("#error-message")).to_contain_text("Không thể tải dữ liệu hợp lệ")
        expect(error_page.locator("#error-message")).not_to_contain_text("quyền")
        mode["value"] = "server-error"
        error_page.locator("#retry").click()
        expect(error_page.locator("#error-message")).to_contain_text("Dữ liệu giá gói")
        mode["value"] = "success"
        error_page.locator("#retry").click()
        expect(error_page.locator("#error")).to_be_hidden()
        expect(error_page.locator("tr.comparison-row:not(.funtap-row)")).to_have_count(44)
        mode["value"] = "all-unavailable"
        error_page.locator("#refresh").click()
        expect(error_page.locator("#status")).to_contain_text(
            "không có tỷ giá FX hợp lệ cho bất kỳ tiền tệ nào ngoài VND"
        )
        expect(currency_row(error_page, "USD")).to_contain_text("Không có ước tính")

        # Responsive layout remains usable.
        page.set_viewport_size({"width": 390, "height": 844})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not errors, errors
        browser.close()
        print("PASS: exact/fallback packages, repeated switching, validation, retained errors, accessibility/mobile")
finally:
    server.terminate()
    server.wait()
