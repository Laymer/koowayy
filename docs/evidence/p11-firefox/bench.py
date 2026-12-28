"""Run one native Windows benchmark. See README.md for parameters and prerequisites."""

import json
import os
import subprocess
import sys
import time
from pathlib import Path

import psutil
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support.ui import WebDriverWait

root = Path(__file__).parent
password = os.environ["E2E_PASSWORD"]
stage = sys.argv[2]
url = os.environ["E2E_BASE_URL"]
key = "-".join(sys.argv[1:5])
probe = (root / "bench.js").read_text()
hover = (root / "bench-hover.js").read_text()
browser = sys.argv[1]
options = getattr(webdriver, browser + "Options")()
if sys.argv[3] == "allow" and browser == "Firefox":
    options.set_preference("ui.prefersReducedMotion", 0)
d = getattr(webdriver, browser)(options=options)
js = d.execute_script


def wait(expr):
    return WebDriverWait(d, 40, 0.1).until(lambda _: js("return " + expr))


def login():
    d.set_window_rect(x=0, y=0, width=2000, height=1200)
    d.fullscreen_window()
    if browser == "Edge":
        d.execute_cdp_cmd(
            "Emulation.setDeviceMetricsOverride",
            {"width": 2560, "height": 1440, "deviceScaleFactor": 1, "mobile": False},
        )
    d.get(url)
    wait('document.querySelector("input")').send_keys("viewer")
    d.find_element(By.CSS_SELECTOR, "input[type=password]").send_keys(
        password, Keys.ENTER
    )
    wait("document.querySelector(\"a[href^='/plants/']\")")


def setup(site):
    d.get(url + "/plants")
    wait("document.querySelector(\"a[href^='/plants/']\")")
    js(
        'Array.from(document.links).find(l=>l.closest("li")?.querySelector(".code").innerText===arguments[0]).click()',
        site,
    )
    wait(
        'document.querySelector(".canvas canvas") && !document.querySelector(".progress")'
    )
    time.sleep(1)
    js(
        '[...document.querySelectorAll("button")].find(b=>b.innerText.trim()==="Diagnostics").click()'
    )
    return js("""
        const c = document.querySelector(".canvas canvas");
        const g = c.getContext("webgl2");
        const e = g.getExtension("WEBGL_debug_renderer_info");
        return {
            viewport: [innerWidth, innerHeight],
            canvas: [c.width, c.height],
            reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
            renderer: e && g.getParameter(e.UNMASKED_RENDERER_WEBGL),
            multi: !!g.getExtension("WEBGL_multi_draw"),
            status: document.querySelector("p.status")?.innerText
        }
    """)


def power():
    js("document.querySelector(\"[aria-label='Nuclear plant']\").click()")
    wait(
        'document.querySelector("[data-testid=plant-power]").innerText.includes("20.00")'
    )


def peak():
    js('document.querySelector(".demand").click()')
    wait('document.querySelector("kw-city-demand")')
    for label, value in [
        ("Time of day", 16),
        ("Weather", "Heatwave"),
        ("Electrification", 100),
    ]:
        js(
            """const e=document.querySelector('[aria-label="'+arguments[0]+'"]');e.value=arguments[1];e.dispatchEvent(new Event(e.tagName==="SELECT"?"change":"input",{bubbles:true}))""",
            label,
            value,
        )
    wait(
        'document.querySelector("[data-testid=city-demand]").textContent.includes("13.42")'
    )
    time.sleep(2.2)


def cpu():
    total = 0
    for p in psutil.Process(d.service.process.pid).children(recursive=True):
        try:
            t = p.cpu_times()
            total += t.system + t.user
        except psutil.NoSuchProcess:
            pass
    return total


def sample(mode, duration=1300):
    start = cpu()
    t = time.monotonic()
    data = d.execute_async_script(probe, mode, duration)
    data["cpuCores"] = round((cpu() - start) / (time.monotonic() - t), 2)
    data["gpuPercent"] = subprocess.check_output(
        ["nvidia-smi", "--query-gpu=utilization.gpu", "--format=csv,noheader,nounits"],
        text=True,
        creationflags=subprocess.CREATE_NO_WINDOW,
    ).strip()
    print(
        mode,
        data["fps"],
        data["diagnostics"].get("Draw calls"),
        data["cpuCores"],
        data["gpuPercent"],
    )
    return data


def override():
    js(
        """let b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Animate energy');if(!b)throw Error('Missing button');if(b.getAttribute("aria-pressed")!=="true")b.click()"""
    )
    time.sleep(0.65)


def run(site):
    result = setup(site)
    print(site, result)
    result["offline"] = sample("stationary")
    if site != "KDH-001":
        power()
        time.sleep(0.65)
        result["powered"] = sample("stationary", 2000)
        if sys.argv[3] == "override":
            override()
            result["override"] = sample("stationary", 2000)
    if sys.argv[4] == "1":
        d.save_screenshot(str(root / (key + "-" + site + ".png")))
    result["hover"] = d.execute_async_script(hover)
    print(result["hover"])
    if site != "KDH-001":
        peak()
        result["peak"] = sample("stationary")
        if sys.argv[4] == "1":
            d.save_screenshot(str(root / (key + "-" + site + "-peak.png")))
    result["orbit"] = sample("orbit")
    time.sleep(0.45)
    result["zoom"] = sample("zoom")
    return result


try:
    login()
    result = {
        "browser": browser,
        "version": d.capabilities["browserVersion"],
        "stage": stage,
        "mode": sys.argv[3],
        "trial": int(sys.argv[4]),
    }
    for site in (
        ["MNP-001", "HBC-001", "KDH-001"] if "full" in sys.argv else ["MNP-001"]
    ):
        result[site] = run(site)
        (root / (key + ".json")).write_text(
            json.dumps(result, ensure_ascii=False), encoding="utf8"
        )
finally:
    d.quit()
