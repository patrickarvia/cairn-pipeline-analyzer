const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const fs = require("node:fs");

(async () => {
  const root = path.resolve(__dirname, "..");
  assert(fs.existsSync(path.join(root, "assets/hubspot-mark.svg")), "HubSpot logo must be bundled");
  assert(fs.existsSync(path.join(root, "assets/salesforce-mark.svg")), "Salesforce logo must be bundled");
  const browser = await chromium.launch({headless:true, ...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {})});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:900}});
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.goto(process.env.TEST_BASE_URL || pathToFileURL(path.join(root, "index.html")).href,{waitUntil:"load"});

    for (const width of [1440,1200,1024,768,390,320]) {
      await page.setViewportSize({width,height:900});
      const layout = await page.evaluate(() => ({
        cards:[...document.querySelectorAll(".entry-grid > .entry-card")].map(el=>{const b=el.getBoundingClientRect();return {x:Math.round(b.x),width:Math.round(b.width)};}),
        actions:[...document.querySelectorAll(".entry-grid .entry-actions")].map(el=>Math.round(el.getBoundingClientRect().y)),
        overflow:document.documentElement.scrollWidth - document.documentElement.clientWidth
      }));
      assert.equal(layout.cards.length,4,"Four entry cards required");
      assert.equal(layout.overflow,0,"No horizontal overflow at "+width);
      assert.equal(new Set(layout.cards.map(c=>c.x)).size,width<=760?1:2,"Responsive columns at "+width);
      if(width>760){
        assert(Math.abs(layout.actions[0]-layout.actions[1])<=2,"First-row actions aligned at "+width);
        assert(Math.abs(layout.actions[2]-layout.actions[3])<=2,"Second-row actions aligned at "+width);
      }
      console.log("PASS premium card layout",width+"px");
    }

    assert.equal(await page.locator("#fileInput").count(),1,"CSV/Excel option intact");
    assert.equal(await page.locator("#hubspotBtn").count(),1,"HubSpot button intact");
    assert.equal(await page.locator("#loadSample").count(),1,"Demo button intact");
    assert.equal(await page.locator(".salesforce-preview button:disabled").count(),1,"Salesforce remains unavailable pending public approval");
    assert.equal(await page.locator("#salesforceBtn").count(),0,"Public Salesforce OAuth must not be introduced prematurely");
    const logo=await page.locator("#hubspotBtn").evaluate(node=>getComputedStyle(node,"::before").backgroundImage);
    assert(logo.includes("hubspot-mark.svg"),"HubSpot logo present");

    await page.setViewportSize({width:1440,height:1000});
    await page.click("#loadSample");
    await page.locator("#sampleReady.visible").waitFor();
    await page.click("#analyzeSampleBtn");
    await page.locator("#results").waitFor({state:"visible"});
    assert.equal(await page.locator("#kTotal").textContent(),"$2,220,000");
    assert.equal(await page.locator("#kSupported").textContent(),"$715,000");
    assert.deepEqual(errors,[],"No browser page errors");
    console.log("Premium production-safe UI checks passed.");
  } finally {
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1});
