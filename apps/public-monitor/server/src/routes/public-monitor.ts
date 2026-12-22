import { Router, type IRouter } from "express";
import { loadPublicSnapshot, getSyncStatus } from "../lib/monitor-sync";
import { bodySync } from "../lib/body-sync";
import { governmentSync } from "../lib/government-sync";
import { loadGovernmentHistory } from "../lib/government-history";

const router: IRouter = Router();

router.get("/public-monitor/governments", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  try {
    res.json(await loadGovernmentHistory());
  } catch (err) {
    req.log.error({ err }, "Government history unavailable");
    res.status(503).json({ error: "נתוני הממשלות אינם זמינים או לא עברו אימות. לא מוצגים נתונים חלופיים." });
  }
});

router.get("/public-monitor/domains", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  try {
    res.json(await governmentSync.load());
  } catch (err) {
    req.log.error({ err }, "Government domains unavailable");
    res.status(503).json({ error: "קטלוג התחומים או העותק השמור אינם זמינים; לא מוצגים נתוני פעילות מומצאים." });
  }
});

router.get("/public-monitor/bodies", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  try {
    res.json(await bodySync.load());
  } catch (err) {
    req.log.error({ err }, "Public body directory unavailable");
    res.status(503).json({ error: "מדריך הגופים אינו זמין כרגע. לא מוצגים נתונים מומצאים." });
  }
});

// These read-only requests do not trigger upstream traffic.
router.get("/public-monitor/sync-status", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  try {
    res.json(await getSyncStatus());
  } catch (err) {
    req.log.error({ err }, "Collector status unavailable");
    res.status(503).json({ error: "מצב העדכון אינו זמין. אין להסיק שהמקורות עודכנו." });
  }
});

router.get("/public-monitor/snapshot", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  try {
    res.json(await loadPublicSnapshot());
  } catch (err) {
    req.log.error({ err }, "Stored public-monitor snapshot unavailable");
    res.status(503).json({
      error: "העותק השמור אינו זמין או לא עבר אימות. אין נתונים חלופיים מומצאים.",
    });
  }
});

export default router;
