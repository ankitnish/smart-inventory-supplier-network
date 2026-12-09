
import { prisma } from "./prisma";
import { scanExpiryAlerts } from "../modules/inventory/expiry.service";

const SCAN_INTERVAL = 60 * 60 * 1000;

let isRunning = false;
let timer: ReturnType<typeof setInterval> | null = null;

export async function runExpiryScan() {
  if (isRunning) return;

  isRunning = true;

  try {
    console.log("[Expiry Scheduler] Starting scan...");

    const shops = await prisma.shop.findMany({
      where: {
        owner: {
          status: "ACTIVE"
        }
      },
      select: {
        id: true
      }
    });

    let totalNotifications = 0;

    for (const shop of shops) {
      try {
        const result = await scanExpiryAlerts(shop.id);

        totalNotifications += result.notificationsCreated;
      } catch (error) {
        console.error(
          `[Expiry Scheduler] Failed for shop ${shop.id}:`,
          error
        );
      }
    }

    console.log(
      `[Expiry Scheduler] Scan completed. Shops: ${shops.length}, Notifications: ${totalNotifications}`
    );
  } catch (error) {
    console.error("[Expiry Scheduler] Scan failed:", error);
  } finally {
    isRunning = false;
  }
}

export function startExpiryScheduler() {
  if (timer) return;

  console.log("[Expiry Scheduler] Started");

  void runExpiryScan();

  timer = setInterval(() => {
    void runExpiryScan();
  }, SCAN_INTERVAL);
}

export function stopExpiryScheduler() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
