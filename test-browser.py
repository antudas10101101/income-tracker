"""Run the rent smoothing regression in a disposable mobile Chromium profile."""
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def add_goal(page, name, amount, deadline):
    page.locator("#addQuick").click()
    form = page.locator("#goalForm")
    form.locator("[name=name]").fill(name)
    form.locator("[name=amount]").fill(str(amount))
    form.locator("[name=deadline]").fill(deadline)
    form.get_by_role("button", name="Save goal").click()
    expect(page.locator("#dashboard")).to_be_visible()


def check_share(card, label, amount):
    row = card.locator(".rowitem").filter(has_text=label)
    expect(row.locator("strong")).to_have_text(amount)


def run():
    handler = partial(QuietHandler, directory=Path(__file__).resolve().parent)
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        try:
            ctx = browser.new_context(**pw.devices["Pixel 7"], timezone_id="UTC")
            page = ctx.new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.clock.install(time="2026-12-04T12:00:00Z")
            page.goto(f"http://127.0.0.1:{server.server_port}/")
            add_goal(page, "Rent", 80000, "2026-12-15")
            add_goal(page, "Other", 40000, "2026-12-08")
            slider = page.get_by_role("slider", name="Target smoothing percentage")
            rent = page.locator("#goalSummary .goal-mini").filter(has_text="Rent")

            slider.fill("100")
            check_share(rent, "Planned for Fri, 4 Dec", "0 Ft")
            expect(rent).to_contain_text("Next allocation")
            slider.fill("50")
            expect(page.locator("#entry .target")).to_have_text("12,334 Ft")
            check_share(rent, "Planned for Fri, 4 Dec", "3,334 Ft")
            check_share(rent, "Daily pace at 0% smoothing", "6,667 Ft")

            page.locator("[data-tab=goals]").click()
            rent_card = page.locator("#goalList .card").filter(has_text="Rent")
            check_share(rent_card, "Planned for Fri, 4 Dec", "3,334 Ft")
            check_share(rent_card, "Daily pace at 0% smoothing", "6,667 Ft")

            page.locator("[data-tab=schedule]").click()
            tomorrow = page.locator(".schedule-row").filter(has_text="Sat, 5 Dec 2026")
            expect(tomorrow.locator(".right strong")).to_have_text("12,333 Ft")
            expect(tomorrow).to_contain_text("Rent: 3,333 Ft")
            page.locator("[data-tab=dashboard]").click()
            page.locator("#logToday").click()
            form = page.locator("#entryForm")
            form.locator("[name=gross]").fill("12334")
            expect(form.get_by_label("Rent", exact=False)).to_have_value("3334")
            form.get_by_role("button", name="Save day").click()
            expect(page.locator("#entry .target")).to_have_text("12,333 Ft")
            check_share(rent, "Planned for Sat, 5 Dec", "3,333 Ft")

            page.wait_for_function("!!navigator.serviceWorker.controller")
            ctx.set_offline(True)
            page.reload()
            expect(page.locator("#entry .target")).to_have_text("12,333 Ft")
            check_share(rent, "Planned for Sat, 5 Dec", "3,333 Ft")
            page.locator("[data-tab=schedule]").click()
            expect(tomorrow).to_contain_text("Rent: 3,333 Ft")
            saved = page.locator(".schedule-row").filter(has_text="Fri, 4 Dec 2026")
            expect(saved).to_contain_text("Target 12,334 Ft · Saved")
            page.locator("[data-tab=dashboard]").click()
            page.clock.fast_forward(48 * 60 * 60 * 1000)
            check_share(rent, "Planned for Sun, 6 Dec", "3,834 Ft")
            expect(page.locator("#entry .target")).to_have_text("14,385 Ft")
            assert not errors, errors
            print("PASS mobile rent smoothing, Schedule, income entry and offline reload")
        finally:
            browser.close()
            server.shutdown()


if __name__ == "__main__":
    run()
