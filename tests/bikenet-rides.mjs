// Fixture rides for the BikeNet checks. The page has no example rides: these are plotted through
// window.__bbn (dev builds only). Rides the plan changes a lot; notes = protected share today -> plan
// (default rider preference Protected Paths, 20 mi; measured 2026-12-23, routing by riding time).
export const RIDES = [
  { a: "Near 2755 15th Street", b: "Boulder High School", la: [40.02638, -105.27693], lb: [40.01344, -105.27581] }, // 48% -> 73%
  { a: "Near 2170 Floral Drive", b: "Centennial Middle School", la: [40.03026, -105.26853], lb: [40.04522, -105.26705] }, // 62% -> 95%
  { a: "Near 1645 Conestoga Street", b: "Manhattan Middle School", la: [40.01568, -105.22876], lb: [39.99435, -105.22912] }, // 14% -> 83%: today's protected route is 48% slower than the lanes ride, past the 30% budget
  { a: "North Boulder", b: "CU campus", la: [40.045, -105.283], lb: [40.0089, -105.2706] }, // 64% -> 96%
];

/** Wait until the street graph has loaded (rides can be routed). */
export const graphReady = (page) => page.waitForFunction(() => window.__bbn?.ready, null, { timeout: 20000 });

/** Plot fixture ride i (wraps around). */
export const loadRide = (page, i = 0) =>
  page.evaluate((x) => window.__bbn.ride(x.la, x.lb, x.a, x.b), RIDES[i % RIDES.length]);
