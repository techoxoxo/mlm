import "dotenv/config";
import puppeteer, { Page, Browser } from "puppeteer-core";
import fs from "fs";
import path from "path";
import { db, pool } from "../src/db";
import { users } from "../src/db/schema";
import { eq } from "drizzle-orm";
import { createSessionToken, COOKIE } from "../src/lib/session";

const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const BASE_URL = "http://localhost:3001";
const ARTIFACT_DIR = "/Users/macbook/.gemini/antigravity-ide/brain/662d8750-fb4a-4fca-a644-34e5f5629678/screenshots";
const OUTPUT_DIR = path.resolve(process.cwd(), "screenshots_showcase");

// Ensure directories exist
fs.mkdirSync(OUTPUT_DIR, { recursive: true });
fs.mkdirSync(path.join(OUTPUT_DIR, "public"), { recursive: true });
fs.mkdirSync(path.join(OUTPUT_DIR, "dashboard"), { recursive: true });
fs.mkdirSync(path.join(OUTPUT_DIR, "admin"), { recursive: true });
fs.mkdirSync(path.join(OUTPUT_DIR, "mobile"), { recursive: true });
fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

async function setupTokens() {
  const admin = await db.query.users.findFirst({ where: eq(users.role, "admin") });
  if (!admin) throw new Error("Admin user not found");

  // Pick an active user with matrix positions & balance
  let user = await db.query.users.findFirst({ where: eq(users.email, "joebinwattmark@gmail.com") });
  if (!user) {
    user = await db.query.users.findFirst({ where: eq(users.role, "user") });
  }
  if (!user) throw new Error("Regular user not found");

  const adminToken = await createSessionToken({ uid: admin.id, role: "admin", email: admin.email });
  const userToken = await createSessionToken({ uid: user.id, role: "user", email: user.email });

  return { adminToken, userToken, admin, user };
}

async function capture(
  page: Page,
  relUrl: string,
  outFilename: string,
  options: {
    fullPage?: boolean;
    waitForSelector?: string;
    delay?: number;
    subfolder?: string;
  } = {}
) {
  const targetUrl = `${BASE_URL}${relUrl}`;
  console.log(`📸 Capturing: ${relUrl} -> ${outFilename}`);

  try {
    await page.goto(targetUrl, { waitUntil: "networkidle2", timeout: 30000 });
  } catch {
    await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 30000 });
  }

  if (options.waitForSelector) {
    try {
      await page.waitForSelector(options.waitForSelector, { timeout: 5000 });
    } catch {}
  }

  if (options.delay) {
    await new Promise((r) => setTimeout(r, options.delay));
  } else {
    await new Promise((r) => setTimeout(r, 1200));
  }

  const subfolder = options.subfolder || "";
  const outPath = path.join(OUTPUT_DIR, subfolder, outFilename);
  const artifactPath = path.join(ARTIFACT_DIR, outFilename);

  try {
    await page.screenshot({
      path: outPath,
      fullPage: !!options.fullPage,
    });
  } catch (err) {
    console.warn(`   ⚠️ fullPage failed for ${outFilename}, falling back to viewport capture...`);
    await page.screenshot({
      path: outPath,
      fullPage: false,
    });
  }

  // Also copy to artifact dir for instant IDE showcase display
  fs.copyFileSync(outPath, artifactPath);
  console.log(`   ✓ Saved to ${outPath}`);
}

async function main() {
  console.log("🚀 Starting complete project showcase screenshot capture...");

  const { adminToken, userToken, admin, user } = await setupTokens();
  console.log(`👤 Using user: ${user.name} (${user.email})`);
  console.log(`🛡️  Using admin: ${admin.name} (${admin.email})`);

  const browser: Browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--window-size=1440,960",
    ],
  });

  try {
    // -------------------------------------------------------------
    // 1. PUBLIC MARKETING & AUTH PAGES
    // -------------------------------------------------------------
    console.log("\n--- Capturing Public Pages ---");
    const publicPage = await browser.newPage();
    await publicPage.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2 });

    // Landing Page Hero
    await capture(publicPage, "/", "01_landing_hero.png", { subfolder: "public", delay: 1500 });
    
    // Landing Page Full
    await capture(publicPage, "/", "02_landing_fullpage.png", { fullPage: true, subfolder: "public", delay: 2000 });

    // Simulator section scroll
    await publicPage.goto(`${BASE_URL}/`, { waitUntil: "networkidle2" });
    await publicPage.evaluate(() => {
      const el = document.querySelector("#matrix-simulator") || document.querySelector("section:nth-of-type(3)");
      if (el) el.scrollIntoView({ behavior: "instant", block: "center" });
    });
    await new Promise((r) => setTimeout(r, 1000));
    await publicPage.screenshot({ path: path.join(OUTPUT_DIR, "public", "03_matrix_simulator.png") });
    fs.copyFileSync(path.join(OUTPUT_DIR, "public", "03_matrix_simulator.png"), path.join(ARTIFACT_DIR, "03_matrix_simulator.png"));

    // Slabs section scroll
    await publicPage.evaluate(() => {
      const el = document.querySelector("#slabs") || document.querySelector("#matrix") || document.querySelector("section:nth-of-type(4)");
      if (el) el.scrollIntoView({ behavior: "instant", block: "center" });
    });
    await new Promise((r) => setTimeout(r, 1000));
    await publicPage.screenshot({ path: path.join(OUTPUT_DIR, "public", "04_slabs_showcase.png") });
    fs.copyFileSync(path.join(OUTPUT_DIR, "public", "04_slabs_showcase.png"), path.join(ARTIFACT_DIR, "04_slabs_showcase.png"));

    // Auth & Legal Pages
    await capture(publicPage, "/login", "05_login_page.png", { subfolder: "public" });
    await capture(publicPage, "/register", "06_register_page.png", { subfolder: "public" });
    await capture(publicPage, "/forgot-password", "07_forgot_password.png", { subfolder: "public" });
    await capture(publicPage, "/privacy", "08_privacy_policy.png", { fullPage: true, subfolder: "public" });
    await capture(publicPage, "/terms", "09_terms_conditions.png", { fullPage: true, subfolder: "public" });
    await capture(publicPage, "/disclaimer", "10_legal_disclaimer.png", { fullPage: true, subfolder: "public" });
    await capture(publicPage, "/refund", "11_refund_policy.png", { fullPage: true, subfolder: "public" });
    await publicPage.close();

    // -------------------------------------------------------------
    // 2. USER DASHBOARD SUITE
    // -------------------------------------------------------------
    console.log("\n--- Capturing User Dashboard Suite ---");
    const userPage = await browser.newPage();
    await userPage.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2 });
    await userPage.setCookie({
      name: COOKIE,
      value: userToken,
      domain: "localhost",
      path: "/",
      httpOnly: true,
    });

    await capture(userPage, "/dashboard", "12_user_dashboard.png", { subfolder: "dashboard", delay: 1500 });
    await capture(userPage, "/dashboard", "12b_user_dashboard_full.png", { fullPage: true, subfolder: "dashboard", delay: 1500 });
    await capture(userPage, "/dashboard/matrix", "13_user_matrix.png", { subfolder: "dashboard", delay: 2000 });
    await capture(userPage, "/dashboard/matrix", "14_user_matrix_full.png", { fullPage: true, subfolder: "dashboard", delay: 2000 });
    await capture(userPage, "/dashboard/network", "15_user_network.png", { fullPage: true, subfolder: "dashboard", delay: 1500 });
    await capture(userPage, "/dashboard/roi-plan", "16_user_roi_plan.png", { fullPage: true, subfolder: "dashboard", delay: 1500 });
    await capture(userPage, "/dashboard/royalty", "17_user_royalty.png", { fullPage: true, subfolder: "dashboard", delay: 1500 });
    await capture(userPage, "/dashboard/wallet", "18_user_wallet.png", { fullPage: true, subfolder: "dashboard", delay: 1500 });
    await capture(userPage, "/dashboard/transactions", "19_user_transactions.png", { fullPage: true, subfolder: "dashboard", delay: 1500 });
    await capture(userPage, "/dashboard/referral", "20_user_referral.png", { fullPage: true, subfolder: "dashboard", delay: 1500 });
    await capture(userPage, "/dashboard/support", "21_user_support.png", { fullPage: true, subfolder: "dashboard", delay: 1500 });
    await capture(userPage, "/dashboard/security", "22_user_security.png", { fullPage: true, subfolder: "dashboard", delay: 1500 });
    await capture(userPage, "/dashboard/guide", "23_user_guide.png", { fullPage: true, subfolder: "dashboard", delay: 1500 });
    await userPage.close();

    // -------------------------------------------------------------
    // 3. ADMIN PANEL SUITE
    // -------------------------------------------------------------
    console.log("\n--- Capturing Admin Panel Suite ---");
    const adminPage = await browser.newPage();
    await adminPage.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2 });
    await adminPage.setCookie({
      name: COOKIE,
      value: adminToken,
      domain: "localhost",
      path: "/",
      httpOnly: true,
    });

    await capture(adminPage, "/admin", "24_admin_dashboard.png", { subfolder: "admin", delay: 1500 });
    await capture(adminPage, "/admin", "24b_admin_dashboard_full.png", { fullPage: true, subfolder: "admin", delay: 1500 });
    await capture(adminPage, "/admin/users", "25_admin_users.png", { fullPage: true, subfolder: "admin", delay: 1500 });
    await capture(adminPage, "/admin/matrix", "26_admin_matrix.png", { fullPage: true, subfolder: "admin", delay: 2000 });
    await capture(adminPage, "/admin/slabs", "27_admin_slabs.png", { fullPage: true, subfolder: "admin", delay: 1500 });
    await capture(adminPage, "/admin/payments", "28_admin_payments.png", { fullPage: true, subfolder: "admin", delay: 1500 });
    await capture(adminPage, "/admin/queue", "29_admin_queue.png", { fullPage: true, subfolder: "admin", delay: 1500 });
    await capture(adminPage, "/admin/roi-plan", "30_admin_roi_plan.png", { fullPage: true, subfolder: "admin", delay: 1500 });
    await capture(adminPage, "/admin/royalty", "31_admin_royalty.png", { fullPage: true, subfolder: "admin", delay: 1500 });
    await capture(adminPage, "/admin/referrals", "32_admin_referrals.png", { fullPage: true, subfolder: "admin", delay: 1500 });
    await capture(adminPage, "/admin/support", "33_admin_support.png", { fullPage: true, subfolder: "admin", delay: 1500 });
    await capture(adminPage, "/admin/auto-upgrade", "34_admin_auto_upgrade.png", { fullPage: true, subfolder: "admin", delay: 1500 });
    await capture(adminPage, "/admin/reports", "35_admin_reports.png", { fullPage: true, subfolder: "admin", delay: 1500 });
    await capture(adminPage, "/admin/settings", "36_admin_settings.png", { fullPage: true, subfolder: "admin", delay: 1500 });
    await adminPage.close();

    // -------------------------------------------------------------
    // 4. MOBILE / RESPONSIVE VIEWS
    // -------------------------------------------------------------
    console.log("\n--- Capturing Mobile Responsive Views ---");
    const mobilePage = await browser.newPage();
    await mobilePage.setViewport({ width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true });

    // Public Mobile
    await capture(mobilePage, "/", "37_mobile_landing.png", { subfolder: "mobile", delay: 1500 });

    // User Mobile
    await mobilePage.setCookie({
      name: COOKIE,
      value: userToken,
      domain: "localhost",
      path: "/",
      httpOnly: true,
    });
    await capture(mobilePage, "/dashboard", "38_mobile_dashboard.png", { subfolder: "mobile", delay: 1500 });
    await capture(mobilePage, "/dashboard/matrix", "39_mobile_matrix.png", { subfolder: "mobile", delay: 2000 });
    await capture(mobilePage, "/dashboard/wallet", "40_mobile_wallet.png", { subfolder: "mobile", delay: 1500 });

    // Admin Mobile
    await mobilePage.deleteCookie({ name: COOKIE, domain: "localhost", path: "/" });
    await mobilePage.setCookie({
      name: COOKIE,
      value: adminToken,
      domain: "localhost",
      path: "/",
      httpOnly: true,
    });
    await capture(mobilePage, "/admin", "41_mobile_admin_dashboard.png", { subfolder: "mobile", delay: 1500 });
    await mobilePage.close();

    console.log("\n🎉 ALL SCREENSHOTS SUCCESSFULLY CAPTURED!");
  } finally {
    await browser.close();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Screenshot capture error:", err);
  process.exit(1);
});
