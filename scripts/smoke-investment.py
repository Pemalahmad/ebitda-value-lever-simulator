"""Exercise Portfolio Lab in Chrome and verify its exported calculations."""

import argparse
import json
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support.ui import Select, WebDriverWait


def run(base_url):
    with TemporaryDirectory(prefix="value-lever-investment-") as directory:
        work = Path(directory)
        options = Options()
        options.add_argument("--headless=new")
        options.add_argument("--window-size=1450,1000")
        options.set_capability("goog:loggingPrefs", {"browser": "ALL"})
        options.add_experimental_option("prefs", {"download.default_directory": directory})
        driver = webdriver.Chrome(options=options)
        wait = WebDriverWait(driver, 15)

        def button(label):
            element = wait.until(lambda browser: browser.find_element(By.XPATH, f"//button[normalize-space()='{label}']"))
            driver.execute_script("arguments[0].scrollIntoView({block:'center'})", element)
            return element

        def control(label):
            return driver.find_element(By.XPATH, f"//label[normalize-space(text())='{label}']/*[self::input or self::textarea or self::select]")

        def downloaded(kind):
            path = work / f"gcc-investment-{kind}.json"
            wait.until(lambda _: path.is_file() and path.stat().st_size > 0)
            return path

        def verify(path):
            subprocess.run([sys.executable, str(Path(__file__).with_name("verify-investment.py")), str(path)], check=True)

        try:
            home = base_url.rstrip("/") + "/"
            driver.get(home + "#tab=portfolio")
            impact = wait.until(lambda browser: browser.find_element(By.ID, "pl-impact"))
            assert driver.execute_script("""
                const section = arguments[0], card = section.querySelector('.impact-board');
                const doc = section.closest('.doc');
                return doc.querySelector('.doc-section') === section
                    && card.getBoundingClientRect().width >= doc.getBoundingClientRect().width * 0.98;
            """, impact)

            def impact_values():
                return [value.text for value in impact.find_elements(By.CSS_SELECTOR, ".kpi-value")]

            wait.until(lambda _: impact_values() == ["AED 39.21bn", "AED 0.0m", "AED 0.0m"])
            quick = button("REIT carve-out & capital recycling")
            quick.click()
            wait.until(lambda _: impact_values() == ["AED 40.49bn", "+AED 1.29bn", "+AED 1.01bn"])
            assert quick.get_attribute("aria-pressed") == "true"
            assert "REIT carve-out" in impact.find_element(By.CSS_SELECTOR, "svg[role='img']").get_attribute("textContent")
            button("Tune play assumptions").click()
            detail = driver.find_element(By.CSS_SELECTOR, "#pl-plays [aria-label='Include REIT carve-out & capital recycling']")
            assert detail.get_attribute("aria-pressed") == "true"
            stake = detail.find_element(By.XPATH, "ancestor::*[contains(@class,'play-card')][1]//label[contains(.,'Stake floated')]//input")
            stake.send_keys(Keys.ARROW_RIGHT)
            wait.until(lambda _: impact_values()[2] != "+AED 1.01bn")
            detail.click()
            wait.until(lambda _: impact_values() == ["AED 39.21bn", "AED 0.0m", "AED 0.0m"])
            assert quick.get_attribute("aria-pressed") == "false"
            print("Verified the full-width Live Impact board, exact play outputs and shared controls.")

            driver.get(home + "?verify=investment#tab=investment")
            preference = (By.ID, "investment-recommendation")
            wait.until(lambda browser: "Pilot" in browser.find_element(*preference).text)
            assert "Country concentration" in driver.find_element(By.ID, "investment-option-full").text
            button("Download model results").click()
            verify(downloaded("results"))

            driver.find_element(By.XPATH, "//summary[normalize-space()='Portfolio exposures and decision limits']").click()
            cap = control("Country concentration cap (%)")
            cap.clear()
            cap.send_keys("28")
            wait.until(lambda browser: "Hold" in browser.find_element(*preference).text)
            button("Load example").click()
            wait.until(lambda browser: "Pilot" in browser.find_element(*preference).text)

            button("Download proposal JSON").click()
            proposal = json.loads(downloaded("proposal").read_text(encoding="utf-8"))
            fixture = (
                ("Committee chair", 1, "chair", "pilot"), ("Senior member", 2, "member", "pilot"),
                ("New member", 1, "member", "hold"),
            )
            for count, (member, order, role, position) in enumerate(fixture, start=1):
                path = work / f"{role}-{order}.json"
                artifact = {**proposal, "kind": "assessment", "ballot": {"member": member, "order": order,
                            "role": role, "position": position, "rationale": "Review sample assumptions.",
                            "challenge": "Verify cash conversion under a freight shock."}}
                path.write_text(json.dumps(artifact), encoding="utf-8")
                control("Import assessment JSON").send_keys(str(path))
                wait.until(lambda browser: f"{count} collected" in browser.find_element(By.ID, "pl-investment").text)

            assert not driver.find_elements(By.CSS_SELECTOR, "[aria-label='Speaking order']")
            wait.until(lambda _: button("Open discussion").is_enabled())
            button("Open discussion").click()
            names = driver.find_elements(By.CSS_SELECTOR, "[aria-label='Speaking order'] .invest-person strong")
            assert [name.text for name in names] == ["New member", "Senior member", "Committee chair"]
            Select(control("Committee decision")).select_by_value("pilot")
            Select(control("Challenge lead")).select_by_visible_text("New member")
            control("Decision rationale").send_keys("Pilot keeps the allocation inside the concentration limit.")
            control("Review, sizing or exit conditions").send_keys("Pause if the operating cash forecast is missed.")
            date = control("Follow-up date")
            driver.execute_script(
                "Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(arguments[0], '2026-12-15');"
                "arguments[0].dispatchEvent(new Event('input',{bubbles:true}));", date,
            )
            button("Download decision minutes").click()
            minutes = downloaded("minutes")
            verify(minutes)
            assert [row["member"] for row in json.loads(minutes.read_text(encoding="utf-8"))["dissent"]] == ["New member"]

            themes = driver.find_elements(By.CSS_SELECTOR, "button[aria-label='Switch to dark mode']")
            if themes:
                themes[0].click()
            wait.until(lambda browser: browser.find_element(By.TAG_NAME, "html").get_attribute("data-theme") == "dark")
            driver.set_window_size(390, 840)
            assert driver.execute_script("return document.documentElement.scrollWidth <= window.innerWidth")
            driver.find_element(By.CSS_SELECTOR, "[role='tab'][aria-selected='true']").click()
            mobile = driver.find_element(By.ID, "pl-impact")
            assert driver.execute_script("""
                const card = arguments[0].querySelector('.impact-board');
                return card.getBoundingClientRect().right <= window.innerWidth && card.scrollWidth <= card.clientWidth + 1;
            """, mobile)
            violations = [entry for entry in driver.get_log("browser") if "content security policy" in entry["message"].lower()]
            assert not violations, violations
            print("Verified stress ranking, tighter risk cap, private collection, chair-last discussion and exported dissent in Chrome.")
        finally:
            driver.quit()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base_url", help="URL of the simulator served from your workspace")
    run(parser.parse_args().base_url)
