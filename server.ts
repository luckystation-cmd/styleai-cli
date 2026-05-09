import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import cors from "cors";
import puppeteer from "puppeteer-extra";
import StealthPlugin from "puppeteer-extra-plugin-stealth";
import chromium from "@sparticuz/chromium";

puppeteer.use(StealthPlugin());

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(cors());
  app.use(express.json());

  // In-memory cache for scraped data
  const cache = new Map<string, { data: any; timestamp: number }>();
  let generationCount = 14329;

  app.get("/api/stats", (req, res) => {
    res.json({ count: generationCount });
  });

  app.post("/api/analyze-url", async (req, res) => {
    const { url } = req.body;

    if (!url) {
      return res.status(400).json({ error: "URL is required" });
    }

    // Check cache (10 mins)
    const cached = cache.get(url);
    if (cached && Date.now() - cached.timestamp < 600000) {
      return res.json(cached.data);
    }

    let browser;
    try {
      console.log(`Scraping: ${url}`);
      
      const chrom = chromium as any;
      browser = await puppeteer.launch({
        args: [
          ...chrom.args, 
          "--no-sandbox", 
          "--disable-setuid-sandbox", 
          "--disable-dev-shm-usage",
          "--disable-blink-features=AutomationControlled",
          "--disable-web-security",
          "--disable-features=IsolateOrigins,site-per-process",
          "--font-render-hinting=none",
          "--enable-font-antialiasing"
        ],
        defaultViewport: chrom.defaultViewport,
        executablePath: await chrom.executablePath(),
        headless: chrom.headless === "shell" ? true : chrom.headless,
      });

      const page = await browser.newPage();
      console.log("Browser page created.");
      
      // Advanced Stealth: Randomized User Agent
      const userAgents = [
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"
      ];
      const selectedUA = userAgents[Math.floor(Math.random() * userAgents.length)];
      
      await page.setUserAgent(selectedUA);
      await page.setExtraHTTPHeaders({
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
        'Accept-Language': 'th-TH,th;q=0.9,en-US;q=0.8,en;q=0.7',
        'Cache-Control': 'no-cache',
        'Pragma': 'no-cache',
        'Sec-Ch-Ua': '"Google Chrome";v="123", "Not:A-Brand";v="8", "Chromium";v="123"',
        'Sec-Ch-Ua-Mobile': '?0',
        'Sec-Ch-Ua-Platform': '"Windows"',
        'Sec-Fetch-Dest': 'document',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-Site': 'none',
        'Sec-Fetch-User': '?1',
        'Upgrade-Insecure-Requests': '1',
        'Referer': 'https://www.google.com/'
      });
      await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
      
      // Inject script to further mask automation and stabilize rendering
      await page.evaluateOnNewDocument(() => {
        // @ts-ignore
        Object.defineProperty(navigator, 'webdriver', { get: () => false });
        // @ts-ignore
        window.chrome = { runtime: {} };
        // @ts-ignore
        navigator.plugins = [1, 2, 3, 4, 5];
        // @ts-ignore
        navigator.languages = ['th-TH', 'th', 'en-US', 'en'];
        // @ts-ignore
        navigator.permissions.query = (parameters: any) =>
          parameters.name === 'notifications'
            ? Promise.resolve({ state: Notification.permission } as any)
            : Promise.resolve({ state: 'granted' } as any);
        
        // Mock hardware concurrency for better stealth
        Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 });
        // @ts-ignore
        navigator.deviceMemory = 8;
      });
      
      // Use a more resilient waitUntil strategy
      try {
        await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
        // Emulate dark mode as many tech sites like Vercel prefer it
        await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
        
        // Wait for potential dynamic content
        await new Promise(r => setTimeout(r, 2000));

        // After DOM is loaded, wait a bit for network to settle, but don't strictly require it
        try {
          // Wait for main content or just a timeout
          await Promise.race([
            page.waitForNetworkIdle({ idleTime: 1500, timeout: 10000 }),
            new Promise(r => setTimeout(r, 10000))
          ]);
        } catch (e) {
          console.log("Network idle wait timeout/interrupted.");
        }
        
        // Try to click away common cookie banners
        await page.evaluate(() => {
          const keywords = ['accept', 'consent', 'agree', 'allow'];
          const buttons = Array.from(document.querySelectorAll('button, a'));
          for (const btn of buttons) {
            const text = (btn as HTMLElement).innerText.toLowerCase();
            if (keywords.some(k => text.includes(k)) && text.length < 20) {
              (btn as HTMLElement).click();
              break;
            }
          }
        }).catch(() => {});

        // Random human delay
        await new Promise(r => setTimeout(r, 3500 + Math.random() * 2000));
      } catch (e) {
        console.log("Navigation error or timeout, attempting to proceed anyway:", e);
      }

      // Check if we hit a challenge page (Cloudflare, etc.)
      const isChallenge = await page.evaluate(() => {
        const text = document.body.innerText.toLowerCase();
        return text.includes('checking your browser') || 
               text.includes('enable javascript') || 
               text.includes('access denied') ||
               text.includes('checking if the site connection is secure');
      });

      if (isChallenge) {
        console.log("Detected possible challenge page, waiting longer...");
        await new Promise(r => setTimeout(r, 6000));
      }

      // Scroll down to trigger lazy loading - limited for better performance
      await page.evaluate(async () => {
        await new Promise<void>((resolve) => {
          let totalHeight = 0;
          const distance = 400;
          const timer = setInterval(() => {
            const scrollHeight = document.body.scrollHeight;
            window.scrollBy(0, distance);
            totalHeight += distance;
            if(totalHeight >= 3000 || totalHeight >= scrollHeight){
              clearInterval(timer);
              window.scrollTo(0, 0);
              resolve();
            }
          }, 200);
        });
      });
      
      // Wait for any final rendering
      await new Promise(r => setTimeout(r, 2000));

      // Check if page actually loaded content
      const hasContent = await page.evaluate(() => document.body.innerText.length > 200);
      if (!hasContent) {
        throw new Error("Page loaded but appears to have no text content (possibly blocked by anti-bot script).");
      }

      // Take screenshot of the top fold
      const screenshot = await page.screenshot({ encoding: "base64", type: "webp", quality: 60 });

      // Analyze page - limit the number of elements further to avoid payload bloat
      const designData = await page.evaluate(`(() => {
        const getStyle = (el) => {
          if (!el) return null;
          const style = window.getComputedStyle(el);
          return {
            color: style.color,
            backgroundColor: style.backgroundColor,
            fontSize: style.fontSize,
            fontFamily: style.fontFamily,
            fontWeight: style.fontWeight,
            lineHeight: style.lineHeight,
            padding: style.padding,
            borderRadius: style.borderRadius,
            display: style.display,
          };
        };

        const buttons = Array.from(document.querySelectorAll("button, a.button, [role='button'], .btn")).slice(0, 10);
        const cards = Array.from(document.querySelectorAll("[class*='card'], [class*='product'], [class*='item']")).slice(0, 8);
        const headings = Array.from(document.querySelectorAll("h1, h2, h3, h4")).slice(0, 12);
        const navLinks = Array.from(document.querySelectorAll("nav a, header a")).slice(0, 10);
        
        const sections = Array.from(document.querySelectorAll("header, footer, nav, aside, main, section")).slice(0, 8);

        const root = document.querySelector(':root');
        const variables = {};
        if (root) {
          const styles = window.getComputedStyle(root);
          const rootProps = Array.from(styles).filter(p => p.startsWith('--')).slice(0, 60);
          rootProps.forEach(p => {
             const val = styles.getPropertyValue(p).trim();
             if (val && val.length < 50) variables[p] = val;
          });
        }

        const metadata = {
          title: document.title,
          description: document.querySelector('meta[name="description"]')?.getAttribute('content') || "",
          keywords: document.querySelector('meta[name="keywords"]')?.getAttribute('content') || "",
        };

        return {
          metadata,
          domain: window.location.hostname,
          body: getStyle(document.body),
          sections: sections.map(s => ({ tag: s.tagName, ...getStyle(s) })),
          headings: headings.map(h => ({ level: h.tagName, text: h.innerText.slice(0, 100), ...getStyle(h) })),
          buttons: buttons.map(b => ({ text: b.innerText.slice(0, 40), ...getStyle(b) })),
          navigation: navLinks.map(l => l.innerText.trim()).filter(Boolean),
          cards: cards.map(c => ({ text: c.innerText.slice(0, 100), ...getStyle(c) })),
          variables
        };
      })()`);

      // Save to cache
      const resultData = { designData, screenshot: `data:image/webp;base64,${screenshot}` };
      cache.set(url, { data: resultData, timestamp: Date.now() });
      generationCount++;

      res.json(resultData);
    } catch (error: any) {
      console.error("Scraping failed:", error);
      res.status(500).json({ error: `Failed to analyze URL: ${error.message}` });
    } finally {
      if (browser) await browser.close();
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
