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
            button("Pin case for comparison").click()
            quick_selector = "[aria-label='Toggle REIT carve-out & capital recycling in live impact']"
            quick = impact.find_element(By.CSS_SELECTOR, quick_selector)
            quick.send_keys(Keys.SPACE)
            wait.until(lambda _: impact_values() == ["AED 40.49bn", "+AED 1.29bn", "+AED 1.01bn"])
            assert quick.get_attribute("aria-pressed") == "true"
            assert "+AED 1.29bn EV" in impact.find_element(By.CLASS_NAME, "lab-reference").text
            button("Value bridge").click()
            assert "REIT carve-out" in impact.find_element(By.CSS_SELECTOR, "ol[aria-label='Enterprise value bridge']").text
            button("EV & cash by play").click()
            button("Tune play assumptions").click()
            detail = driver.find_element(By.CSS_SELECTOR, "#pl-plays [aria-label='Include REIT carve-out & capital recycling']")
            assert detail.get_attribute("aria-pressed") == "true"
            stake = detail.find_element(By.XPATH, "ancestor::*[contains(@class,'play-card')][1]//label[contains(.,'Stake floated')]//input")
            stake.send_keys(Keys.ARROW_RIGHT)
            wait.until(lambda _: impact_values()[2] != "+AED 1.01bn")
            detail.click()
            wait.until(lambda _: impact_values() == ["AED 39.21bn", "AED 0.0m", "AED 0.0m"])
            assert impact.find_element(By.CSS_SELECTOR, quick_selector).get_attribute("aria-pressed") == "false"
            button("Tune play assumptions").click()
            previously = impact.find_element(By.CSS_SELECTOR, ".lab-inspector .lab-metric-list").get_attribute("textContent")
            stake.send_keys(Keys.ARROW_RIGHT)
            wait.until(lambda _: previously != impact.find_element(By.CSS_SELECTOR, ".lab-inspector .lab-metric-list").get_attribute("textContent"))
            assert impact_values() == ["AED 39.21bn", "AED 0.0m", "AED 0.0m"]
            assert impact.find_element(By.CSS_SELECTOR, quick_selector).get_attribute("aria-pressed") == "false"
            button("Clear reference").click()
            print("Verified the full-width Live Impact board, reference deltas, bridge and excluded play preview.")

            driver.get(home + "?verify=risk#tab=risk")
            detail = wait.until(lambda browser: browser.find_element(By.CSS_SELECTOR, "[aria-label='Selected allocation']"))
            wait.until(lambda _: "Pilot · 8%" in detail.text and "17.12%" in detail.text)
            button("Full · 20%").click()
            assert "Country concentration" in detail.text and "Limit breach" in detail.text and "-5.00 pp" in detail.text
            button("Stress matrix").click()
            stress = wait.until(lambda browser: browser.find_element(By.CSS_SELECTOR, "[aria-label='Selected stress scenario']"))
            assert "Demand and liquidity shock" in stress.text and "-19.31%" in stress.text
            pilot = driver.find_element(By.CSS_SELECTOR, "[aria-label='Shipping disruption, Pilot, -3.75%']")
            pilot.send_keys(Keys.SPACE)
            assert "Shipping disruption" in stress.text and "Funding spread" in stress.text and "-3.18 pp" in stress.text
            button("vs Hold").click()
            assert driver.find_element(By.CSS_SELECTOR, "[aria-label='Shipping disruption, Pilot, +0.30 pp']").get_attribute("aria-pressed") == "true"
            button("Allocation risk").click()
            assert "Pilot · 8%" in driver.find_element(By.CSS_SELECTOR, "[aria-label='Selected allocation']").text
            assert "tab=risk" in driver.current_url
            print("Verified risk headroom, synchronized allocation selection, stress returns and factor attribution.")

            driver.get(home + "?verify=cases#tab=cases")

            def save_case(name):
                control("Case name").send_keys(name)
                button("Save case").click()
                wait.until(lambda browser: f"Saved {name}." in browser.find_element(By.CLASS_NAME, "case-capture").text)

            save_case("Baseline")
            button("Live impact").click()
            driver.find_element(By.CSS_SELECTOR, quick_selector).send_keys(Keys.SPACE)
            button("Saved cases").click()
            save_case("Capital recycling")

            button("GCC review").click()
            driver.find_element(By.XPATH, "//summary[normalize-space()='Portfolio exposures and decision limits']").click()
            cap = control("Country concentration cap (%)")
            cap.clear()
            cap.send_keys("28")
            wait.until(lambda browser: "Hold" in browser.find_element(By.ID, "investment-recommendation").text)
            button("Saved cases").click()
            save_case("Tighter country limit")
            driver.refresh()
            comparison_selector = "[aria-label='Value, cash and allocation comparison']"
            compare = wait.until(lambda browser: browser.find_element(By.CSS_SELECTOR, comparison_selector))

            def comparison_row(label):
                row = compare.find_element(By.XPATH, f".//tr[th[normalize-space()='{label}']]")
                return [cell.text for cell in row.find_elements(By.TAG_NAME, "td")]

            wait.until(lambda _: comparison_row("Portfolio value (AED)") == ["AED 39.21bn", "AED 40.49bn", "AED 40.49bn"])
            assert comparison_row("Net cash from plays (AED)") == ["AED 0.0m", "+AED 1.01bn", "+AED 1.01bn"]
            assert comparison_row("Stress allocation") == ["Pilot · 8%", "Pilot · 8%", "Hold · 0%"]
            Select(control("Baseline case")).select_by_visible_text("Capital recycling")
            assert comparison_row("Value vs baseline (AED)") == ["−AED 1.29bn", "Baseline", "AED 0.0m"]
            Select(control("Stress allocation")).select_by_value("pilot")
            assert comparison_row("Risk limits") == ["Within limits", "Within limits", "Country concentration"]
            driver.find_element(By.XPATH, "//summary[normalize-space()='Scenario returns']").click()
            assert len(driver.find_elements(By.CSS_SELECTOR, "[aria-label='Returns by shared scenario'] tbody tr")) == 5

            def case_file(extension):
                return wait.until(lambda _: next(work.glob(f"portfolio-committee-*.{extension}"), None))

            button("Export committee report").click()
            report = case_file("html").read_text(encoding="utf-8")
            assert "Committee case comparison" in report and "Country concentration" in report and "Tighter country limit" in report
            assert "Returns by shared scenario" in report and "Demand and liquidity shock" in report
            button("Download comparison JSON").click()
            saved_json = case_file("json")
            verify(saved_json)
            content = json.loads(saved_json.read_text(encoding="utf-8"))
            assert len(content["cases"]) == 3 and content["allocation"] == "pilot"
            assert all("ballots" not in item for item in content["cases"])
            driver.find_element(By.CSS_SELECTOR, "[aria-label='Load Tighter country limit into the Lab']").send_keys(Keys.SPACE)
            wait.until(lambda browser: "Loaded Tighter country limit" in browser.find_element(By.CLASS_NAME, "case-capture").text)
            assert "Hold" in driver.find_element(By.ID, "investment-recommendation").text
            assert comparison_row("Portfolio value (AED)") == ["AED 39.21bn", "AED 40.49bn", "AED 40.49bn"]
            remove = driver.find_element(By.CSS_SELECTOR, "[aria-label='Delete Tighter country limit']")
            remove.send_keys(Keys.SPACE)
            button("Confirm delete").click()
            wait.until(lambda _: comparison_row("Portfolio value (AED)") == ["AED 39.21bn", "AED 40.49bn"])
            print("Verified three saved cases after reload, baseline rebasing, allocation selection, exports, load and delete.")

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
            dense = {**proposal, "inputs": {**proposal["inputs"], "scenarios": [
                {**scenario, "label": f'{scenario["label"]} {index + 1}', "weight": scenario["weight"] / 4}
                for scenario in proposal["inputs"]["scenarios"] for index in range(4)
            ]}}
            dense_path = work / "dense-proposal.json"
            dense_path.write_text(json.dumps(dense), encoding="utf-8")
            control("Import proposal JSON").send_keys(str(dense_path))
            wait.until(lambda browser: "Proposal loaded" in browser.find_element(By.ID, "pl-investment").text)
            button("Explore allocation risk").click()
            button("Stress matrix").click()
            matrix = driver.find_element(By.CSS_SELECTOR, "[aria-label='Scenario comparison matrix']")
            assert len(matrix.find_elements(By.CSS_SELECTOR, "tbody tr")) == 20
            assert driver.execute_script("return arguments[0].scrollHeight > arguments[0].clientHeight", matrix)
            control("Import proposal JSON").send_keys(str(downloaded("proposal")))
            wait.until(lambda browser: len(browser.find_elements(By.CSS_SELECTOR, ".lab-stress-matrix tbody tr")) == 5)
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
            assert driver.execute_script("""
                const nav = document.querySelector('.top > .tabs');
                const { left, right } = nav.getBoundingClientRect();
                return document.documentElement.scrollWidth <= window.innerWidth && Array.from(nav.children).every(tab => {
                    const rect = tab.getBoundingClientRect();
                    return rect.left >= left && rect.right <= right;
                });
            """)
            driver.find_element(By.CSS_SELECTOR, "[role='tab'][aria-selected='true']").click()
            for view in ["Live impact", "Allocation risk", "Stress matrix", "Saved cases"]:
                button(view).click()
                assert driver.execute_script("""
                    const card = document.querySelector('.impact-board');
                    return card.getBoundingClientRect().right <= window.innerWidth && card.scrollWidth <= card.clientWidth + 1;
                """)
            assert not driver.find_element(By.CSS_SELECTOR, "[aria-label='Load Baseline into the Lab']").is_enabled()
            assert button("Export committee report").is_enabled()
            violations = [entry for entry in driver.get_log("browser") if "content security policy" in entry["message"].lower()]
            assert not violations, violations
            print("Verified stress ranking, tighter risk cap, private collection, chair-last discussion and exported dissent in Chrome.")
        finally:
            driver.quit()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base_url", help="URL of the simulator served from your workspace")
    run(parser.parse_args().base_url)
